#include "adapter.h"
#include <assert.h>
#include <math.h>
#include <stdio.h>

static int calls;
static BNSize measure(BNNodeConstRef node, float width, BNMeasureMode wm, float height, BNMeasureMode hm) {
    assert(BNNodeGetContext(node)==&calls && isnan(height) && hm==BNMeasureModeUndefined);
    calls++;
    if (wm==BNMeasureModeUndefined) { assert(isnan(width)); return (BNSize){300,10}; }
    assert(wm==BNMeasureModeAtMost);
    return (BNSize){width,ceilf(300/width)*10};
}

static void constrained(void) {
    BNNodeRef parent=BNNodeNew(), a=BNNodeNew(), b=BNNodeNew();
    BNNodeStyleSetFlexDirection(parent,BNFlexDirectionRow);
    BNNodeStyleSetFlexGrow(a,1);
    BNNodeStyleSetFlexGrow(b,1);
    BNNodeStyleSetMaxWidth(a,30);
    BNNodeInsertChild(parent,a,0);
    BNNodeInsertChild(parent,b,1);
    BNNodeCalculateLayout(parent,200,100,BNDirectionLTR);
    assert(BNNodeLayoutGetWidth(a)==30 && BNNodeLayoutGetWidth(b)==170);
    BNNodeStyleSetPositionType(a,BNPositionTypeAbsolute);
    BNNodeStyleSetPosition(a,BNEdgeRight,10);
    BNNodeStyleSetPosition(a,BNEdgeLeft,165);
    BNNodeStyleSetHeight(a,10);
    BNNodeStyleSetAlignItems(parent,BNAlignCenter);
    BNNodeCalculateLayout(parent,200,100,BNDirectionLTR);
    assert(BNNodeLayoutGetTop(a)==45 && BNNodeLayoutGetLeft(a)==165 && BNNodeLayoutGetWidth(a)==25);
    BNNodeStyleSetPadding(a,BNEdgeHorizontal,18);
    BNNodeStyleSetPadding(a,BNEdgeVertical,15);
    BNNodeCalculateLayout(parent,200,100,BNDirectionLTR);
    assert(BNNodeLayoutGetWidth(a)==36 && BNNodeLayoutGetHeight(a)==30);
    BNNodeFreeRecursive(parent);
}

static void wrapped(void) {
    BNNodeRef parent=BNNodeNew();
    BNNodeStyleSetFlexDirection(parent,BNFlexDirectionRow);
    BNNodeStyleSetFlexWrap(parent,BNWrapWrapReverse);
    BNNodeStyleSetAlignContent(parent,BNAlignSpaceBetween);
    for (int i=0;i<4;i++) {
        BNNodeRef item=BNNodeNew();
        BNNodeStyleSetWidth(item,60);
        BNNodeStyleSetHeight(item,30);
        BNNodeInsertChild(parent,item,i);
    }
    BNNodeCalculateLayout(parent,140,100,BNDirectionLTR);
    assert(BNNodeLayoutGetTop(BNNodeGetChild(parent,0))==70);
    assert(BNNodeLayoutGetTop(BNNodeGetChild(parent,3))==0);
    BNNodeFreeRecursive(parent);
}

static void absolute_ratio(void) {
    BNNodeRef root=BNNodeNew(), child=BNNodeNew();
    BNNodeInsertChild(root,child,0);
    BNNodeStyleSetPositionType(child,BNPositionTypeAbsolute);
    BNNodeStyleSetPosition(child,BNEdgeLeft,0);
    BNNodeStyleSetPosition(child,BNEdgeRight,0);
    BNNodeStyleSetPosition(child,BNEdgeBottom,5);
    BNNodeStyleSetAspectRatio(child,2);
    BNNodeCalculateLayout(root,200,180,BNDirectionLTR);
    assert(BNNodeLayoutGetHeight(child)==100 && BNNodeLayoutGetTop(child)==75);
    BNNodeStyleSetHeight(child,20);
    BNNodeCalculateLayout(root,200,180,BNDirectionLTR);
    assert(BNNodeLayoutGetHeight(child)==20 && BNNodeLayoutGetWidth(child)==200);
    BNNodeFreeRecursive(root);
}

static void cross_constraints(void) {
    BNNodeRef root=BNNodeNew(), a=BNNodeNew(), b=BNNodeNew();
    BNNodeStyleSetFlexDirection(root,BNFlexDirectionRow);
    BNNodeStyleSetFlexWrap(root,BNWrapWrap);
    BNNodeInsertChild(root,a,0);
    BNNodeInsertChild(root,b,1);
    for (int i=0;i<2;i++) {
        BNNodeRef node=BNNodeGetChild(root,i);
        BNNodeStyleSetWidth(node,60);
        BNNodeStyleSetHeight(node,120);
        BNNodeStyleSetMaxHeightPercent(node,50);
    }
    BNNodeCalculateLayout(root,100,200,BNDirectionLTR);
    assert(BNNodeLayoutGetHeight(a)==100 && BNNodeLayoutGetTop(b)==100);
    BNNodeFreeRecursive(root);
}

static void auto_margin(void) {
    BNNodeRef root=BNNodeNew(), child=BNNodeNew();
    BNNodeInsertChild(root,child,0);
    BNNodeStyleSetFlexDirection(root,BNFlexDirectionRow);
    BNNodeStyleSetHeight(child,20);
    BNNodeStyleSetWidth(child,20);
    BNNodeStyleSetMarginAuto(child,BNEdgeTop);
    BNNodeCalculateLayout(root,200,100,BNDirectionLTR);
    assert(BNNodeLayoutGetTop(child)==80);
    BNNodeStyleSetMarginAuto(child,BNEdgeBottom);
    BNNodeCalculateLayout(root,200,100,BNDirectionLTR);
    assert(BNNodeLayoutGetTop(child)==40);
    BNNodeFreeRecursive(root);
}

static void percentages(void) {
    BNNodeRef root=BNNodeNew(), parent=root;
    for (int i=0;i<8;i++) {
        BNNodeRef child=BNNodeNew();
        BNNodeStyleSetWidthPercent(child,50);
        BNNodeStyleSetHeight(child,10);
        BNNodeInsertChild(parent,child,0);
        parent=child;
    }
    assert(BNNodeCalculateLayout(root,256,100,BNDirectionLTR));
    assert(!BNNodeCalculateLayout(root,NAN,100,BNDirectionLTR));
    assert(BNNodeLayoutGetWidth(parent)==1);
    assert(BNNodeCalculateLayout(root,512,100,BNDirectionLTR));
    assert(BNNodeLayoutGetWidth(parent)==2);
    BNNodeFreeRecursive(root);
}

static void nested_percentages(void) {
    BNNodeRef root=BNNodeNew(), panel=BNNodeNew(), child=BNNodeNew(), sibling=BNNodeNew();
    BNNodeInsertChild(root,panel,0);
    BNNodeInsertChild(panel,child,0);
    BNNodeInsertChild(panel,sibling,1);
    BNNodeStyleSetPadding(panel,BNEdgeAll,10);
    BNNodeStyleSetHeightPercent(child,50);
    BNNodeStyleSetHeight(sibling,50);
    BNNodeStyleSetDisplay(sibling,BNDisplayNone);
    assert(BNNodeCalculateLayout(root,360,640,BNDirectionLTR));
    assert(BNNodeLayoutGetHeight(panel)==330 && BNNodeLayoutGetHeight(child)==155);
    BNNodeStyleSetDisplay(sibling,BNDisplayFlex);
    assert(BNNodeCalculateLayout(root,360,640,BNDirectionLTR));
    assert(BNNodeLayoutGetHeight(panel)==380 && BNNodeLayoutGetTop(sibling)==190);
    BNNodeStyleSetDisplay(sibling,BNDisplayNone);
    assert(BNNodeCalculateLayout(root,360,320,BNDirectionLTR));
    assert(BNNodeLayoutGetHeight(panel)==170 && BNNodeLayoutGetHeight(child)==75);
    BNNodeStyleSetHeight(panel,100);
    assert(BNNodeCalculateLayout(root,360,320,BNDirectionLTR));
    assert(BNNodeLayoutGetHeight(panel)==100 && BNNodeLayoutGetHeight(child)==40);
    BNNodeFreeRecursive(root);
}

static void capped_percentages(void) {
    BNNodeRef root=BNNodeNew(), panel=BNNodeNew(), child=BNNodeNew();
    BNNodeInsertChild(root,panel,0);
    BNNodeInsertChild(panel,child,0);
    BNNodeStyleSetAlignItems(root,BNAlignFlexStart);
    BNNodeStyleSetFlexDirection(panel,BNFlexDirectionRow);
    BNNodeStyleSetPadding(panel,BNEdgeAll,10);
    BNNodeStyleSetWidthPercent(child,50);
    BNNodeStyleSetHeight(child,20);
    BNNodeStyleSetMaxWidth(panel,100);
    assert(BNNodeCalculateLayout(root,360,640,BNDirectionLTR));
    assert(BNNodeLayoutGetWidth(panel)==60 && BNNodeLayoutGetWidth(child)==40);
    BNNodeStyleSetMinWidth(panel,200);
    assert(BNNodeCalculateLayout(root,200,640,BNDirectionLTR));
    assert(BNNodeLayoutGetWidth(panel)==200 && BNNodeLayoutGetWidth(child)==90);
    BNNodeStyleSetMinWidth(panel,0);
    BNNodeStyleSetMaxWidthPercent(panel,50);
    assert(BNNodeCalculateLayout(root,360,640,BNDirectionLTR));
    assert(BNNodeLayoutGetWidth(panel)==100 && BNNodeLayoutGetWidth(child)==80);
    assert(BNNodeCalculateLayout(root,240,640,BNDirectionLTR));
    assert(BNNodeLayoutGetWidth(panel)==70 && BNNodeLayoutGetWidth(child)==50);
    BNNodeFreeRecursive(root);
}

static void stretched_ratio(void) {
    BNNodeRef stage=BNNodeNew(), video=BNNodeNew();
    BNNodeInsertChild(stage,video,0);
    BNNodeStyleSetJustifyContent(stage,BNJustifyCenter);
    BNNodeStyleSetPadding(stage,BNEdgeAll,10);
    BNNodeStyleSetMargin(video,BNEdgeHorizontal,5);
    BNNodeStyleSetAspectRatio(video,16.f/9.f);
    assert(BNNodeCalculateLayout(stage,350,400,BNDirectionLTR));
    assert(BNNodeLayoutGetWidth(video)==320 && BNNodeLayoutGetHeight(video)==180);
    assert(BNNodeLayoutGetLeft(video)==15 && BNNodeLayoutGetTop(video)==110);
    BNNodeStyleSetAlignSelf(video,BNAlignCenter);
    assert(BNNodeCalculateLayout(stage,350,400,BNDirectionLTR));
    assert(BNNodeLayoutGetWidth(video)==0 && BNNodeLayoutGetHeight(video)==0);
    BNNodeStyleSetAlignSelf(video,BNAlignStretch);
    BNNodeStyleSetFlexDirection(stage,BNFlexDirectionRow);
    BNNodeStyleSetMargin(video,BNEdgeVertical,5);
    assert(BNNodeCalculateLayout(stage,420,210,BNDirectionLTR));
    assert(BNNodeLayoutGetWidth(video)==320 && BNNodeLayoutGetHeight(video)==180);
    assert(BNNodeLayoutGetLeft(video)==50 && BNNodeLayoutGetTop(video)==15);
    BNNodeStyleSetWidth(video,160);
    assert(BNNodeCalculateLayout(stage,420,210,BNDirectionLTR));
    assert(BNNodeLayoutGetWidth(video)==160 && BNNodeLayoutGetHeight(video)==90);
    BNNodeFreeRecursive(stage);

    BNNodeRef page=BNNodeNew(), card=BNNodeNew(), poster=BNNodeNew(), next=BNNodeNew();
    BNNodeInsertChild(page,card,0);
    BNNodeInsertChild(page,next,1);
    BNNodeInsertChild(card,poster,0);
    BNNodeStyleSetPadding(card,BNEdgeAll,10);
    BNNodeStyleSetAspectRatio(poster,2);
    assert(BNNodeCalculateLayout(page,340,600,BNDirectionLTR));
    assert(BNNodeLayoutGetHeight(card)==180 && BNNodeLayoutGetTop(next)==180);
    BNNodeStyleSetDisplay(poster,BNDisplayNone);
    assert(BNNodeCalculateLayout(page,340,600,BNDirectionLTR));
    assert(BNNodeLayoutGetHeight(card)==20 && BNNodeLayoutGetTop(next)==20);
    BNNodeStyleSetDisplay(poster,BNDisplayFlex);
    assert(BNNodeCalculateLayout(page,260,600,BNDirectionLTR));
    assert(BNNodeLayoutGetHeight(card)==140 && BNNodeLayoutGetTop(next)==140);
    BNNodeStyleSetFlexDirection(card,BNFlexDirectionRow);
    assert(BNNodeCalculateLayout(page,360,640,BNDirectionLTR));
    assert(BNNodeLayoutGetHeight(card)==20 && BNNodeLayoutGetWidth(poster)==0);
    BNNodeRef caption=BNNodeNew();
    BNNodeInsertChild(card,caption,1);
    BNNodeStyleSetHeight(caption,40);
    assert(BNNodeCalculateLayout(page,360,640,BNDirectionLTR));
    assert(BNNodeLayoutGetHeight(card)==60 && BNNodeLayoutGetWidth(poster)==80);
    BNNodeStyleSetDisplay(caption,BNDisplayNone);
    assert(BNNodeCalculateLayout(page,360,640,BNDirectionLTR));
    assert(BNNodeLayoutGetHeight(card)==20 && BNNodeLayoutGetWidth(poster)==0);
    BNNodeFreeRecursive(page);
}

static void insetChanges(void) {
    BNNodeRef root = BNNodeNew(), child = BNNodeNew();
    BNNodeInsertChild(root,child,0);
    BNNodeStyleSetPaddingPercent(root,BNEdgeAll,10);
    BNNodeStyleSetWidth(child,20);
    assert(BNNodeCalculateLayout(root,100,100,BNDirectionLTR));
    assert(BNNodeLayoutGetLeft(child)==10);
    assert(BNNodeCalculateLayout(root,200,100,BNDirectionLTR));
    assert(BNNodeLayoutGetLeft(child)==20);
    BNNodeStyleSetPadding(root,BNEdgeStart,5);
    BNNodeStyleSetBorder(root,BNEdgeLeft,1);
    BNNodeStyleSetMargin(child,BNEdgeLeft,3);
    BNNodeStyleSetPosition(child,BNEdgeLeft,2);
    assert(BNNodeCalculateLayout(root,200,100,BNDirectionLTR));
    assert(BNNodeLayoutGetLeft(child)==11);
    BNNodeStyleSetPadding(root,BNEdgeStart,NAN);
    BNNodeStyleSetMarginAuto(child,BNEdgeLeft);
    assert(BNNodeCalculateLayout(root,200,100,BNDirectionLTR));
    assert(BNNodeLayoutGetLeft(child)==162);
    BNNodeFreeRecursive(root);
}

static void recurring(void) {
    unsigned char cache[4096] = {0};
    BNNodeRef root = BNNodeNew(), child = BNNodeNew();
    BNNodeInsertChild(root,child,0);
    BNNodeStyleSetHeight(child,30);
    for (int i=0; i<12; i++) {
        int width = 90 + (i%3)*10;
        assert(BNNodeCalculateCached(root,width,70,BNDirectionLTR,cache,sizeof cache));
        assert(BNNodeLayoutGetWidth(child)==width);
    }
    BNNodeStyleSetHeight(child,23);
    assert(BNNodeCalculateCached(root,110,70,BNDirectionLTR,cache,sizeof cache));
    assert(BNNodeLayoutGetHeight(child)==23);
    BNNodeStyleSetHeight(child,30);
    assert(BNNodeCalculateCached(root,110,70,BNDirectionLTR,cache,sizeof cache));
    assert(BNNodeLayoutGetHeight(child)==30);
    assert(BNNodeCalculateCached(root,120,70,BNDirectionLTR,cache,1));
    assert(BNNodeLayoutGetWidth(child)==120);
    BNNodeSetContext(child,&calls);
    BNNodeSetMeasureFunc(child,measure);
    for (int i=0; i<2; i++) {
        calls=0;
        assert(BNNodeCalculateCached(root,110,70,BNDirectionLTR,cache,sizeof cache));
        assert(calls>0);
    }
    calls=0;
    BNNodeFreeRecursive(root);
}

static void recurringPrefixes(void) {
    unsigned char cache[8192] = {0};
    BNNodeRef root=BNNodeNew(), row=BNNodeNew(), leaf=BNNodeNew();
    BNNodeInsertChild(root,row,0);
    BNNodeInsertChild(row,leaf,0);
    BNNodeStyleSetHeight(row,50);
    for (int i=0; i<15; ++i) {
        int w = 10+(i%3);
        BNNodeStyleSetWidth(leaf,w);
        assert(BNNodeCalculateCached(root,200,90,BNDirectionLTR,cache,sizeof cache));
        assert(BNNodeLayoutGetWidth(leaf)==w && BNNodeLayoutGetHeight(row)==50);
    }
    BNNodeFreeRecursive(leaf);
    leaf = BNNodeNew();
    BNNodeInsertChild(root,leaf,1);
    BNNodeStyleSetWidth(leaf,12);
    assert(BNNodeCalculateCached(root,200,90,BNDirectionLTR,cache,sizeof cache));
    assert(BNNodeLayoutGetTop(leaf)==50);
    BNNodeFreeRecursive(root);

    root = BNNodeNew();
    for (int i=0; i<300; i++) {
        BNNodeRef child=BNNodeNew();
        BNNodeStyleSetHeight(child,1);
        BNNodeInsertChild(root,child,i);
    }
    assert(BNNodeCalculateCached(root,200,400,BNDirectionLTR,cache,sizeof cache));
    assert(BNNodeLayoutGetTop(BNNodeGetChild(root,299))==299);
    BNNodeFreeRecursive(root);
}

static void changingCacheCapacity(void) {
    unsigned char cache[4096] = {0};
    BNNodeRef root=BNNodeNew(), child=BNNodeNew(), other=BNNodeNew();
    BNNodeInsertChild(root,child,0);
    BNNodeStyleSetHeight(child,27);
    assert(BNNodeCalculateCached(root,180,140,BNDirectionLTR,cache,sizeof cache));
    float before[16], after[16];
    assert(BNNodeCopyFrames(root,before,2));
    assert(BNNodeCalculateCached(other,95,70,BNDirectionLTR,cache,1651));
    assert(BNNodeCalculateCached(root,180,140,BNDirectionLTR,cache,sizeof cache));
    assert(BNNodeCopyFrames(root,after,2));
    for (int i=0; i<16; i++) assert(before[i]==after[i]);
    BNNodeFreeRecursive(root);
    BNNodeFreeRecursive(other);
}

static void batchFrames(void) {
    unsigned char cache[8192] = {0};
    float frame[32], expected[32];
    BNNodeRef root=BNNodeNew(), group=BNNodeNew(), leaf=BNNodeNew(), sibling=BNNodeNew();
    BNNodeInsertChild(root,group,0);
    BNNodeInsertChild(group,leaf,0);
    BNNodeInsertChild(root,sibling,1);
    BNNodeStyleSetHeight(sibling,13);
    assert(!BNNodeCalculateBatch(root,120,90,cache,sizeof cache,frame,3));
    assert(!BNNodeCalculateBatch(root,120,90,cache,sizeof cache,NULL,4));
    for (int i=0; i<10; i++) {
        BNNodeStyleSetHeight(leaf,i%2 ? 25 : 17);
        if (i==5) BNNodeStyleSetGap(group,BNGutterAll,2);
        if (i==7) BNNodeStyleSetPadding(leaf,BNEdgeLeft,5);
        assert(BNNodeCalculateLayout(root,120,90,BNDirectionLTR));
        assert(BNNodeCopyFrames(root,expected,4));
        for (int j=0; j<32; j++) frame[j]=-1;
        assert(BNNodeCalculateBatch(root,120,90,cache,sizeof cache,frame,4));
        for (int j=0; j<32; j++) assert(frame[j]==expected[j]);
        assert(BNNodeCalculateCached(root,120,90,BNDirectionLTR,cache,sizeof cache));
        assert(BNNodeLayoutGetHeight(sibling)==13);
    }
    BNNodeSetContext(leaf,&calls);
    BNNodeSetMeasureFunc(leaf,measure);
    for (int i=0; i<2; i++) {
        calls=0;
        assert(BNNodeCalculateBatch(root,120,90,cache,sizeof cache,frame,4));
        assert(calls>0);
    }
    calls=0;
    BNNodeFreeRecursive(root);
}

static void lateInsets(void) {
    BNNodeRef root=BNNodeNew(), item=BNNodeNew();
    BNNodeInsertChild(root,item,0);
    BNNodeStyleSetWidth(item,20);
    BNNodeStyleSetHeight(item,10);
    assert(BNNodeCalculateLayout(root,100,80,BNDirectionLTR));
    assert(BNNodeLayoutGetLeft(item)==0 && BNNodeLayoutGetTop(item)==0);
    BNNodeStyleSetPaddingPercent(root,BNEdgeLeft,10);
    BNNodeStyleSetMarginAuto(item,BNEdgeLeft);
    assert(BNNodeCalculateLayout(root,100,80,BNDirectionLTR));
    assert(BNNodeLayoutGetLeft(item)==80 && BNNodeLayoutGetTop(item)==0);
    BNNodeStyleSetMargin(item,BNEdgeLeft,5);
    BNNodeStyleSetPadding(root,BNEdgeTop,7);
    assert(BNNodeCalculateLayout(root,100,80,BNDirectionLTR));
    assert(BNNodeLayoutGetLeft(item)==15 && BNNodeLayoutGetTop(item)==7);
    BNNodeFreeRecursive(root);
}

int main(void) {
    lateInsets();
    batchFrames();
    changingCacheCapacity();
    recurringPrefixes();
    recurring();
    insetChanges();
    stretched_ratio();
    absolute_ratio();
    cross_constraints();
    auto_margin();
    percentages();
    nested_percentages();
    capped_percentages();
    constrained();
    wrapped();
    BNNodeRef root=BNNodeNew(), first=BNNodeNew(), second=BNNodeNew(), a=BNNodeNew(), b=BNNodeNew(), c=BNNodeNew();
    BNNodeStyleSetPadding(root,BNEdgeHorizontal,10);
    BNNodeStyleSetPadding(root,BNEdgeLeft,20);
    BNNodeStyleSetPadding(root,BNEdgeStart,15);
    BNNodeStyleSetPadding(root,BNEdgeAll,5);
    BNNodeStyleSetGap(root,BNGutterAll,15);
    BNNodeStyleSetGap(root,BNGutterRow,5);
    BNNodeStyleSetHeight(first,100);
    BNNodeStyleSetFlexDirection(first,BNFlexDirectionRow);
    BNNodeStyleSetWidthPercent(a,50);
    BNNodeStyleSetFlex(b,1);
    BNNodeStyleSetPadding(second,BNEdgeAll,5);
    BNNodeStyleSetMarginPercent(second,BNEdgeLeft,10);
    BNNodeSetContext(c,&calls);
    BNNodeSetMeasureFunc(c,measure);
    BNNodeInsertChild(first,a,0);
    BNNodeInsertChild(first,b,1);
    BNNodeInsertChild(second,c,0);
    BNNodeInsertChild(root,second,0);
    BNNodeInsertChild(root,first,0);
    BNNodeCalculateLayout(root,225,500,BNDirectionLTR);
    assert(BNNodeGetChildCount(root)==2 && BNNodeGetChild(root,1)==second);
    assert(BNNodeLayoutGetLeft(first)==15 && BNNodeLayoutGetTop(first)==5 && BNNodeLayoutGetWidth(first)==200);
    assert(BNNodeLayoutGetWidth(a)==100 && BNNodeLayoutGetLeft(b)==100 && BNNodeLayoutGetWidth(b)==100);
    assert(BNNodeLayoutGetPadding(root,BNEdgeRight)==10);
    assert(BNNodeLayoutGetLeft(second)==35 && BNNodeLayoutGetTop(second)==110 && BNNodeLayoutGetWidth(second)==180);
    assert(BNNodeLayoutGetWidth(c)==170 && BNNodeLayoutGetHeight(c)==20 && BNNodeLayoutGetHeight(second)==30);
    assert(calls==2);
    float batch[6*8] = {-1};
    assert(!BNNodeCopyFrames(root,batch,5) && batch[0]==-1);
    assert(!BNNodeCopyFrames(root,NULL,6));
    assert(BNNodeCopyFrames(root,batch,6));
    BNNodeRef mounted[] = {root,first,a,b,second,c};
    for (int i=0; i<6; i++) {
        float *f = batch+i*8;
        assert(f[0]==BNNodeLayoutGetLeft(mounted[i]) && f[1]==BNNodeLayoutGetTop(mounted[i]));
        assert(f[2]==BNNodeLayoutGetWidth(mounted[i]) && f[3]==BNNodeLayoutGetHeight(mounted[i]));
        for (int e=0; e<4; e++) assert(f[4+e]==BNNodeLayoutGetPadding(mounted[i],e));
    }
    BNNodeStyleSetDisplay(first,BNDisplayNone);
    BNNodeCalculateLayout(root,125,200,BNDirectionLTR);
    assert(BNNodeLayoutGetWidth(a)==0 && BNNodeLayoutGetTop(second)==5 && BNNodeLayoutGetWidth(c)==80 && BNNodeLayoutGetHeight(c)==40);
    BNNodeStyleSetDisplay(first,BNDisplayFlex);
    BNNodeStyleSetWidth(a,20);
    BNNodeCalculateLayout(root,125,300,BNDirectionLTR);
    assert(BNNodeLayoutGetWidth(a)==20 && BNNodeLayoutGetWidth(b)==80 && BNNodeLayoutGetTop(second)==110);
    BNNodeStyleSetDisplay(root,BNDisplayNone);
    BNNodeCalculateLayout(root,125,300,BNDirectionLTR);
    assert(BNNodeLayoutGetWidth(root)==0 && BNNodeLayoutGetHeight(c)==0);
    BNNodeStyleSetDisplay(root,BNDisplayFlex);
    BNNodeStyleSetMaxWidth(root,125);
    BNNodeCalculateLayout(root,200,300,BNDirectionLTR);
    assert(BNNodeLayoutGetWidth(root)==125 && BNNodeLayoutGetWidth(c)==80);
    BNNodeFreeRecursive(first);
    assert(BNNodeGetChildCount(root)==1 && BNNodeGetChild(root,0)==second);
    BNNodeCalculateLayout(root,125,300,BNDirectionLTR);
    assert(BNNodeLayoutGetTop(second)==5 && BNNodeLayoutGetHeight(c)==40);
    BNNodeFreeRecursive(root);
    puts("Passed BFS, stretched media, padding precedence, margins, percentages, flex, natural measure, remeasure, hidden descendants and restoration");
}
