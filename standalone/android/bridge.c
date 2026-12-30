#include <jni.h>
#include <stdlib.h>
#include <arm_neon.h>
#include <string.h>
#include <stdint.h>

#include "blood_app.h"

#define NAME(method) Java_dev_bloodnative_tour_Engine_##method
#define BYTES(buffer) ((uint8_t *)(*env)->GetDirectBufferAddress(env, buffer))
#define SIZE(buffer) ((size_t)(*env)->GetDirectBufferCapacity(env, buffer))


JNIEXPORT jstring JNICALL NAME(trap)(JNIEnv *env, jobject self) {
  const char *text = blood_last_trap_msg();
  return (*env)->NewStringUTF(env, text ? text : "no message");
}

JNIEXPORT jlong JNICALL NAME(open)(JNIEnv *env, jobject self, jobject out) {
  return bn_open(BYTES(out), SIZE(out));
}

JNIEXPORT jlong JNICALL NAME(step)(JNIEnv *env, jobject self, jlong lo, jlong hi, jobject input, jint length, jobject out) {
  return bn_step((uint32_t)lo, (uint32_t)hi, BYTES(input), (size_t)length, BYTES(out), SIZE(out));
}

JNIEXPORT jlong JNICALL NAME(rest)(JNIEnv *env, jobject self, jlong lo, jlong hi, jobject out) {
  return bn_rest((uint32_t)lo, (uint32_t)hi, BYTES(out), SIZE(out));
}



JNIEXPORT jlong JNICALL NAME(close)(JNIEnv *env, jobject self, jlong lo, jlong hi) {
  return bn_close((uint32_t)lo, (uint32_t)hi);
}

#include "adapter.h"
#include <string.h>
#include <stdlib.h>
#include <math.h>
#define LAYOUT(name) Java_dev_bloodnative_tour_BloodLayout_##name
#define NODE(x) ((BNNodeRef)(intptr_t)(x))

JNIEXPORT jlong JNICALL LAYOUT(create)(JNIEnv *env, jclass cls) {
    return (jlong)(intptr_t)BNNodeNew();
}

static void release(JNIEnv *env, BNNodeRef node) {
    jobject view = BNNodeGetContext(node);
    if (view) (*env)->DeleteGlobalRef(env, view);
    for (size_t i = 0; i < BNNodeGetChildCount(node); i++)
        release(env, BNNodeGetChild(node, i));
}

JNIEXPORT void JNICALL LAYOUT(free)(JNIEnv *env, jclass cls, jlong root) {
    release(env, NODE(root));
    BNNodeFreeRecursive(NODE(root));
}

JNIEXPORT void JNICALL LAYOUT(add)(JNIEnv *env, jclass cls, jlong parent, jlong child) {
    BNNodeInsertChild(NODE(parent), NODE(child), BNNodeGetChildCount(NODE(parent)));
}

static _Thread_local JNIEnv *current;
static _Thread_local jclass layoutClass;

static BNSize sizeView(BNNodeConstRef node, float w, BNMeasureMode wm, float h, BNMeasureMode hm) {
    JNIEnv *env = current;
    BNSize size = {0,0};
    if ((*env)->ExceptionCheck(env)) return size;
    jmethodID method = (*env)->GetStaticMethodID(env, layoutClass, "size", "(Landroid/view/View;FIFI)[F");
    if (!method) return size;
    jfloatArray a = (*env)->CallStaticObjectMethod(env, layoutClass, method, BNNodeGetContext(node), w, wm, h, hm);
    if (!a) return size;
    float pair[2];
    (*env)->GetFloatArrayRegion(env, a, 0, 2, pair);
    (*env)->DeleteLocalRef(env,a);
    return (BNSize){pair[0],pair[1]};
}

JNIEXPORT void JNICALL LAYOUT(measure)(JNIEnv *env, jclass cls, jlong node, jobject view) {
    BNNodeRef n = NODE(node);
    jobject old = BNNodeGetContext(n);
    if (old) (*env)->DeleteGlobalRef(env,old);
    BNNodeSetContext(n,(*env)->NewGlobalRef(env,view));
    BNNodeSetMeasureFunc(n,sizeView);
}

JNIEXPORT jboolean JNICALL LAYOUT(layout)(JNIEnv *env, jclass cls, jlong root, jfloat width, jfloat height, jobject cache) {
    current = env;
    layoutClass = cls;
    int success = BNNodeCalculateCached(NODE(root),width,height,BNDirectionLTR,BYTES(cache),SIZE(cache));
    current = NULL;
    layoutClass = NULL;
    return success ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL LAYOUT(frames)(JNIEnv *env, jclass cls, jlong root, jfloatArray out, jint count) {
    if (!root || !out || count <= 0 || count > (*env)->GetArrayLength(env,out)/8) return JNI_FALSE;
    jfloat *data = (*env)->GetPrimitiveArrayCritical(env,out,NULL);
    if (!data) return JNI_FALSE;
    int ok = BNNodeCopyFrames(NODE(root),data,(size_t)count);
    (*env)->ReleasePrimitiveArrayCritical(env,out,data,0);
    return ok ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL LAYOUT(solvePixels)(JNIEnv *env, jclass cls, jlong root, jfloat width, jfloat height,
        jobject cache, jintArray out, jint count, jfloat density) {
    if (!root || !out || count <= 0 || count > (*env)->GetArrayLength(env,out)/4) return JNI_FALSE;
    float local[256*8];
    float *frames = count <= 256 ? local : malloc((size_t)count*8*sizeof(float));
    if (!frames) return JNI_FALSE;
    current = env;
    layoutClass = cls;
    int ok = BNNodeCalculateBatch(NODE(root),width,height,BYTES(cache),SIZE(cache),frames,(size_t)count);
    current = NULL;
    layoutClass = NULL;
    if (ok && !(*env)->ExceptionCheck(env)) {
        for (int i=0; i<count; i++) {
            float32x4_t scaled = vmulq_n_f32(vld1q_f32(frames+i*8),density);
            float32x4_t base = vrndmq_f32(scaled);
            uint32x4_t up = vcgeq_f32(vsubq_f32(scaled,base),vdupq_n_f32(0.5f));
            int32x4_t rounded = vsubq_s32(vcvtq_s32_f32(base),vreinterpretq_s32_u32(up));
            memcpy(frames+i*4,&rounded,sizeof(rounded));
        }
        (*env)->SetIntArrayRegion(env,out,0,count*4,(const jint *)frames);
    }
    if (frames != local) free(frames);
    return ok ? JNI_TRUE : JNI_FALSE;
}

static int option(const char *v,const char **items) {
    for (int i=0; items[i]; i++) if (!strcmp(items[i],v)) return i;
    return 0;
}

static void apply(BNNodeRef n,const char *key,const char *v) {
    int pct = strchr(v,'%') != NULL;
    float f = strcmp(v,"auto") ? strtof(v,NULL) : NAN;
    const char *align[] = {"auto","flex-start","center","flex-end","stretch","baseline","space-between","space-around","space-evenly",NULL};
    const char *edges[] = {"Left","Top","Right","Bottom","Start","End","Horizontal","Vertical","",NULL};
    const char *positions[] = {"left","top","right","bottom","start","end",NULL};
#define KEY(k) (!strcmp(key,k))
#define DIM(k,p) if (KEY(k)) { (pct ? BNNodeStyleSet##p##Percent : BNNodeStyleSet##p)(n,f); return; }
    DIM("width",Width)
    DIM("height",Height)
    DIM("minWidth",MinWidth)
    DIM("minHeight",MinHeight)
    DIM("maxWidth",MaxWidth)
    DIM("maxHeight",MaxHeight)
    DIM("flexBasis",FlexBasis)
    if (KEY("flex")) BNNodeStyleSetFlex(n,f);
    else if (KEY("flexGrow")) BNNodeStyleSetFlexGrow(n,f);
    else if (KEY("flexShrink")) BNNodeStyleSetFlexShrink(n,f);
    else if (KEY("aspectRatio")) BNNodeStyleSetAspectRatio(n,f);
    else if (KEY("gap") || KEY("rowGap") || KEY("columnGap")) BNNodeStyleSetGap(n,KEY("gap") ? BNGutterAll : KEY("rowGap") ? BNGutterRow : BNGutterColumn,f);
    else if (KEY("flexDirection")) BNNodeStyleSetFlexDirection(n,option(v,(const char*[]){"column","column-reverse","row","row-reverse",NULL}));
    else if (KEY("flexWrap")) BNNodeStyleSetFlexWrap(n,option(v,(const char*[]){"nowrap","wrap","wrap-reverse",NULL}));
    else if (KEY("display")) BNNodeStyleSetDisplay(n,!strcmp(v,"none") ? BNDisplayNone : BNDisplayFlex);
    else if (KEY("overflow")) BNNodeStyleSetOverflow(n,option(v,(const char*[]){"visible","hidden","scroll",NULL}));
    else if (KEY("position")) BNNodeStyleSetPositionType(n,!strcmp(v,"absolute") ? BNPositionTypeAbsolute : BNPositionTypeRelative);
    else if (KEY("justifyContent")) BNNodeStyleSetJustifyContent(n,option(v,(const char*[]){"flex-start","center","flex-end","space-between","space-around","space-evenly",NULL}));
    else if (KEY("alignItems")) BNNodeStyleSetAlignItems(n,option(v,align));
    else if (KEY("alignSelf")) BNNodeStyleSetAlignSelf(n,option(v,align));
    else if (KEY("alignContent")) BNNodeStyleSetAlignContent(n,option(v,align));
    else if (!strncmp(key,"padding",7)) (pct ? BNNodeStyleSetPaddingPercent : BNNodeStyleSetPadding)(n,option(key+7,edges),f);
    else if (!strncmp(key,"margin",6)) {
        int edge = option(key+6,edges);
        if (isnan(f)) BNNodeStyleSetMarginAuto(n,edge);
        else (pct ? BNNodeStyleSetMarginPercent : BNNodeStyleSetMargin)(n,edge,f);
    } else if (KEY("borderWidth")) BNNodeStyleSetBorder(n,BNEdgeAll,f);
    else if (KEY("borderLeftWidth")) BNNodeStyleSetBorder(n,BNEdgeLeft,f);
    else if (KEY("borderTopWidth")) BNNodeStyleSetBorder(n,BNEdgeTop,f);
    else if (KEY("borderRightWidth")) BNNodeStyleSetBorder(n,BNEdgeRight,f);
    else if (KEY("borderBottomWidth")) BNNodeStyleSetBorder(n,BNEdgeBottom,f);
    else for (int i = 0; positions[i]; i++) if (KEY(positions[i]))
        (pct ? BNNodeStyleSetPositionPercent : BNNodeStyleSetPosition)(n,i,f);
}

JNIEXPORT void JNICALL LAYOUT(style)(JNIEnv *env, jclass cls, jlong node, jstring key, jstring value) {
    const char *k = (*env)->GetStringUTFChars(env,key,NULL);
    const char *v = (*env)->GetStringUTFChars(env,value,NULL);
    apply(NODE(node),k,v);
    (*env)->ReleaseStringUTFChars(env,key,k);
    (*env)->ReleaseStringUTFChars(env,value,v);
}

extern uint32_t bn_wave(float *field, size_t count, float x, float pull);
JNIEXPORT jboolean JNICALL Java_dev_bloodnative_tour_LiquidView_wave(JNIEnv *env, jclass cls, jfloatArray a, jfloat x, jfloat pull) {
    float *p = (*env)->GetFloatArrayElements(env,a,NULL);
    if (!p) return JNI_FALSE;
    uint32_t moving = bn_wave(p, (*env)->GetArrayLength(env,a), x,pull);
    (*env)->ReleaseFloatArrayElements(env,a,p,0);
    return moving ? JNI_TRUE : JNI_FALSE;
}
