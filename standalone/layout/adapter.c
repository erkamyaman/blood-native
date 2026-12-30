#include "adapter.h"
#include <math.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

extern uint32_t bn_layout(float *, size_t, float *, size_t, float *, size_t, float, float);

enum {
    FirstChild, Children, Width, Height, MinWidth, MinHeight, MaxWidth, MaxHeight,
    FlexBasis, FlexGrow, FlexShrink, Flex, AspectRatio, Direction, Justify, AlignItems,
    AlignSelf, Wrap, Absolute, Hidden, RowGap, ColumnGap, Padding, Margin = 26,
    Position = 30, Border = 34, MeasuredWidth = 38, MeasuredHeight, DimensionUnits,
    EdgeUnits = 47, Scroll = 59, AlignContent, Measured = 63, StyleCount
};
enum { WorkCount = 16, FrameCount = 10, MeasureWidth = 8, MaxMeasurePasses = 8 };
enum { Pad, Space, Offset, Stroke, InsetCount };
enum { Points, Percent, Auto };
typedef struct { float value; unsigned char unit; } Length;

struct BNNode {
    BNNodeRef parent;
    BNNodeRef *children;
    size_t count, capacity, subtreeSize;
    void *context;
    BNMeasureFunc measure;
    float style[StyleCount], frame[FrameCount];
    Length insets[InsetCount][BNEdgeAll + 1];
    float gap[BNGutterAll + 1];
    float lastWidth;
    unsigned insetGroups;
};

BNNodeRef BNNodeNew(void) {
    BNNodeRef node = calloc(1, sizeof(*node));
    if (!node) return NULL;
    node->subtreeSize = 1;
    for (int k = Width; k <= AspectRatio; k++) node->style[k] = NAN;
    node->style[AlignItems] = BNAlignStretch;
    node->style[AlignContent] = BNAlignFlexStart;
    for (int k = RowGap; k <= MeasuredHeight; k++) node->style[k] = NAN;
    for (int g = 0; g <= BNGutterAll; g++) node->gap[g] = NAN;
    return node;
}

void BNNodeFreeRecursive(BNNodeRef node) {
    if (!node) return;
    if (node->parent) {
        BNNodeRef parent = node->parent;
        size_t i = 0;
        while (i < parent->count && parent->children[i] != node) i++;
        if (i == parent->count) return;
        parent->count--;
        memmove(parent->children + i, parent->children + i + 1, (parent->count - i) * sizeof(*parent->children));
        for (BNNodeRef n = parent; n; n = n->parent) n->subtreeSize -= node->subtreeSize;
        node->parent = NULL;
    }
    while (node) {
        if (node->count) {
            node = node->children[--node->count];
        } else {
            BNNodeRef parent = node->parent;
            free(node->children);
            free(node);
            node = parent;
        }
    }
}

size_t BNNodeGetChildCount(BNNodeConstRef node) { return node->count; }

BNNodeRef BNNodeGetChild(BNNodeConstRef node, size_t i) {
    return i < node->count ? node->children[i] : NULL;
}

void BNNodeInsertChild(BNNodeRef node, BNNodeRef child, size_t index) {
    if (!node || !child || child->parent || index > node->count) return;
    for (BNNodeRef n = node; n; n = n->parent)
        if (n == child) return;
    if (node->count == node->capacity) {
        size_t cap = node->capacity ? node->capacity * 2 : 4;
        if (cap <= node->capacity || cap > SIZE_MAX / sizeof(*node->children)) abort();
        BNNodeRef *children = realloc(node->children, cap * sizeof(*children));
        if (!children) abort();
        node->children = children;
        node->capacity = cap;
    }
    memmove(node->children + index + 1, node->children + index, (node->count - index) * sizeof(*node->children));
    node->children[index] = child;
    node->count++;
    child->parent = node;
    for (BNNodeRef n = node; n; n = n->parent) n->subtreeSize += child->subtreeSize;
}

void BNNodeSetContext(BNNodeRef node, void *context) { node->context = context; }
void *BNNodeGetContext(BNNodeConstRef node) { return node->context; }
void BNNodeSetMeasureFunc(BNNodeRef node, BNMeasureFunc measure) { node->measure = measure; }

float BNNodeLayoutGetLeft(BNNodeConstRef node) { return node->frame[0]; }
float BNNodeLayoutGetTop(BNNodeConstRef node) { return node->frame[1]; }
float BNNodeLayoutGetWidth(BNNodeConstRef node) { return node->frame[2]; }
float BNNodeLayoutGetHeight(BNNodeConstRef node) { return node->frame[3]; }
float BNNodeLayoutGetPadding(BNNodeConstRef node, BNEdge edge) {
    return (unsigned)edge <= BNEdgeBottom ? node->frame[4 + edge] : 0;
}

#define SETTER(name, type, key, value) \
    void BNNodeStyleSet##name(BNNodeRef node, type v) { node->style[key] = value; }
SETTER(FlexDirection, BNFlexDirection, Direction, v)
SETTER(JustifyContent, BNJustify, Justify, v)
SETTER(AlignItems, BNAlign, AlignItems, v)
SETTER(AlignSelf, BNAlign, AlignSelf, v)
SETTER(AlignContent, BNAlign, AlignContent, v)
SETTER(FlexWrap, BNWrap, Wrap, v)
SETTER(PositionType, BNPositionType, Absolute, v == BNPositionTypeAbsolute)
SETTER(Display, BNDisplay, Hidden, v == BNDisplayNone)
SETTER(Overflow, BNOverflow, Scroll, v == BNOverflowScroll)
SETTER(Flex, float, Flex, v)
SETTER(FlexGrow, float, FlexGrow, v)
SETTER(FlexShrink, float, FlexShrink, v)
SETTER(AspectRatio, float, AspectRatio, v)
#undef SETTER

#define DIMENSION(name) \
    void BNNodeStyleSet##name(BNNodeRef node, float v) { \
        node->style[name] = v; \
        node->style[DimensionUnits + name - Width] = Points; \
    } \
    void BNNodeStyleSet##name##Percent(BNNodeRef node, float v) { \
        node->style[name] = v; \
        node->style[DimensionUnits + name - Width] = Percent; \
    }
DIMENSION(Width)
DIMENSION(Height)
DIMENSION(MinWidth)
DIMENSION(MinHeight)
DIMENSION(MaxWidth)
DIMENSION(MaxHeight)
DIMENSION(FlexBasis)
#undef DIMENSION

void BNNodeStyleSetGap(BNNodeRef node, BNGutter gutter, float value) {
    if ((unsigned)gutter <= BNGutterAll) node->gap[gutter] = value;
}

static void setInset(BNNodeRef node, unsigned group, BNEdge edge, Length length) {
    if ((unsigned)edge > BNEdgeAll) return;
    // Most views never set edge overrides. Initialize a group on its first use.
    if (!(node->insetGroups & (1u << group))) {
        for (int e = 0; e <= BNEdgeAll; e++) node->insets[group][e].value = NAN;
        node->insetGroups |= 1u << group;
    }
    node->insets[group][edge] = length;
}

#define INSET(name, group, units) \
    void BNNodeStyleSet##name(BNNodeRef node, BNEdge edge, float value) { \
        setInset(node, group, edge, (Length){value, units}); \
    }
INSET(Padding, Pad, Points)
INSET(PaddingPercent, Pad, Percent)
INSET(Margin, Space, Points)
INSET(MarginPercent, Space, Percent)
INSET(Position, Offset, Points)
INSET(PositionPercent, Offset, Percent)
INSET(Border, Stroke, Points)
#undef INSET

void BNNodeStyleSetMarginAuto(BNNodeRef node, BNEdge edge) {
    setInset(node, Space, edge, (Length){0, Auto});
}

static Length resolve(const Length *values, int edge) {
    int axis = edge % 2 ? BNEdgeVertical : BNEdgeHorizontal;
    if (axis == BNEdgeHorizontal) {
        int logical = edge == BNEdgeLeft ? BNEdgeStart : BNEdgeEnd;
        if (isfinite(values[logical].value)) return values[logical];
    }
    if (isfinite(values[edge].value)) return values[edge];
    if (isfinite(values[axis].value)) return values[axis];
    return values[BNEdgeAll];
}

static void encode(BNNodeRef node, float *style, size_t first) {
    memcpy(style, node->style, sizeof(node->style));
    style[FirstChild] = node->count ? (float)first : 0;
    style[Children] = (float)node->count;
    style[RowGap] = isfinite(node->gap[BNGutterRow]) ? node->gap[BNGutterRow] : node->gap[BNGutterAll];
    style[ColumnGap] = isfinite(node->gap[BNGutterColumn]) ? node->gap[BNGutterColumn] : node->gap[BNGutterAll];
    for (int group = 0; node->insetGroups && group < InsetCount; group++) {
        if (!(node->insetGroups & (1u << group))) continue;
        for (int edge = 0; edge < 4; edge++) {
            Length length = resolve(node->insets[group], edge);
            int k = group * 4 + edge;
            style[Padding + k] = length.value;
            if (group != Stroke) style[EdgeUnits + k] = length.unit;
        }
    }
    style[Measured] = node->measure != NULL;
}

static int measure(BNNodeRef node, float *style, float width) {
    BNMeasureMode mode = width < 0 ? BNMeasureModeUndefined : BNMeasureModeAtMost;
    BNSize size = node->measure(node, width < 0 ? NAN : width, mode, NAN, BNMeasureModeUndefined);
    node->lastWidth = width;
    if (!isfinite(size.width) || size.width < 0) size.width = 0;
    if (!isfinite(size.height) || size.height < 0) size.height = 0;
    int changed = size.width != style[MeasuredWidth] || size.height != style[MeasuredHeight];
    style[MeasuredWidth] = size.width;
    style[MeasuredHeight] = size.height;
    return changed;
}

int BNNodeCalculateLayout(BNNodeRef root, float width, float height, BNDirection direction) {
    return BNNodeCalculateCached(root,width,height,direction,NULL,0);
}

static int calculate(BNNodeRef root, float width, float height, BNDirection direction,
                          unsigned char *cache, size_t capacity, float *batch) {
    if (!root || direction != BNDirectionLTR || root->subtreeSize > 1000000) return 0;
    int success = 0;
    size_t count = root->subtreeSize;
    enum { Slots = 3, LocalNodes = 256 };
    if (cache && capacity > sizeof(capacity)) {
        size_t previous;
        memcpy(&previous,cache,sizeof(previous));
        if (previous != capacity) {
            memcpy(cache,&capacity,sizeof(capacity));
            memset(cache+sizeof(capacity),0,capacity-sizeof(capacity));
        }
        cache += sizeof(capacity);
        capacity -= sizeof(capacity);
    } else {
        cache = NULL;
    }
    size_t stride = cache ? (capacity-1)/Slots : 0;
    size_t styleBytes = count*StyleCount*sizeof(float);
    size_t frameBytes = count*(batch ? 8 : FrameCount)*sizeof(float);
    float key[] = {batch ? -(float)count : (float)count,width,height};
    unsigned char *slot = NULL;
    BNNodeRef local[LocalNodes];
    BNNodeRef *nodes = count <= LocalNodes ? local : malloc(count*sizeof(*nodes));
    if (!nodes) return 0;
    float *styles = NULL;
    const unsigned char *matches[Slots];
    size_t matching = 0;
    if (cache && sizeof(key)+styleBytes+frameBytes <= stride) {
        slot = cache+1+(cache[0]%Slots)*stride;
        for (size_t i=0; i<Slots; i++) {
            const unsigned char *entry = cache+1+i*stride;
            if (!memcmp(entry,key,sizeof(key))) matches[matching++] = entry+sizeof(key);
        }
    }
    nodes[0] = root;
    size_t next = 1;
    int hasMeasure = 0;
    for (size_t i = 0; i < count; i++) {
        BNNodeRef node = nodes[i];
        if (!node || node->count > count - next) goto cleanup;
        if (matching) {
            float tmp[StyleCount];
            const float *encoded = node->style;
            if (node->count || node->insetGroups || node->measure || isfinite(node->gap[BNGutterAll]) ||
                isfinite(node->gap[BNGutterRow]) || isfinite(node->gap[BNGutterColumn])) {
                encode(node,tmp,next);
                encoded = tmp;
            }
            size_t offset = i*sizeof(tmp);
            const unsigned char *prefix = matches[0];
            for (size_t j=0; j<matching;) {
                if (node->measure || memcmp(matches[j]+offset,encoded,sizeof(tmp)))
                    matches[j] = matches[--matching];
                else j++;
            }
            if (!matching) {
                styles = malloc(count*(StyleCount+WorkCount+FrameCount)*sizeof(float));
                if (!styles) goto cleanup;
                memcpy(styles,prefix,offset);
                memcpy(styles+i*StyleCount,encoded,sizeof(tmp));
            }
        } else {
            if (!styles) {
                styles = malloc(count*(StyleCount+WorkCount+FrameCount)*sizeof(float));
                if (!styles) goto cleanup;
            }
            encode(node,styles+i*StyleCount,next);
        }
        for (size_t k = 0; k < node->count; k++) nodes[next++] = node->children[k];
        if (node->measure) {
            hasMeasure = 1;
            slot = NULL;
            measure(node, styles+i*StyleCount, -1);
        }
    }
    if (matching) {
        const unsigned char *saved = matches[0]+styleBytes;
        if (batch) memcpy(batch,saved,frameBytes);
        else for (size_t i=0; i<count; i++)
            memcpy(nodes[i]->frame,saved+i*sizeof(nodes[i]->frame),sizeof(nodes[i]->frame));
        success = 1;
        goto cleanup;
    }
    if (!styles) goto cleanup;
    float *work = styles + count * StyleCount;
    float *frames = work + count * WorkCount;
    memset(work,0,count*(WorkCount+FrameCount)*sizeof(float));
    for (int pass = 0; pass < MaxMeasurePasses; pass++) {
        if (!bn_layout(styles, count * StyleCount, work, count * WorkCount, frames, count * FrameCount, width, height)) break;
        int changed = 0;
        for (size_t i = 0; hasMeasure && i < count; i++) {
            BNNodeRef node = nodes[i];
            if (!node->measure || pass + 1 == MaxMeasurePasses) continue;
            float requested = frames[i * FrameCount + MeasureWidth];
            if (!isfinite(requested) || requested < 0) requested = -1;
            if (fabsf(requested - node->lastWidth) > 0.001f)
                changed |= measure(node, styles + i * StyleCount, requested);
        }
        if (!changed) {
            goto publish;
        }
    }
    goto cleanup;
publish:
    for (size_t i = 0; i < count; i++)
        memcpy(nodes[i]->frame, frames + i * FrameCount, sizeof(nodes[i]->frame));
    if (batch && !BNNodeCopyFrames(root,batch,count)) goto cleanup;
    if (slot) {
        memcpy(slot,key,sizeof(key));
        memcpy(slot+sizeof(key),styles,styleBytes);
        memcpy(slot+sizeof(key)+styleBytes,batch ? batch : frames,frameBytes);
        cache[0] = (cache[0]+1)%Slots;
    }
    success = 1;
cleanup:
    free(styles);
    if (nodes != local) free(nodes);
    return success;
}

static float *copyFrames(BNNodeConstRef node, float *out) {
    memcpy(out,node->frame,8*sizeof(float));
    out += 8;
    for (size_t i=0; i<node->count; i++) out = copyFrames(node->children[i],out);
    return out;
}

int BNNodeCopyFrames(BNNodeConstRef root, float *out, size_t count) {
    if (!root || !out || root->subtreeSize != count) return 0;
    copyFrames(root,out);
    return 1;
}

int BNNodeCalculateCached(BNNodeRef root, float width, float height, BNDirection direction,
                          unsigned char *cache, size_t capacity) {
    return calculate(root,width,height,direction,cache,capacity,NULL);
}

int BNNodeCalculateBatch(BNNodeRef root, float width, float height, unsigned char *cache,
                         size_t capacity, float *batch, size_t count) {
    if (!root || !batch || root->subtreeSize != count) return 0;
    return calculate(root,width,height,BNDirectionLTR,cache,capacity,batch);
}
