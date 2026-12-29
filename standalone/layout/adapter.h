#ifndef PLASMA_LAYOUT_ADAPTER_H
#define PLASMA_LAYOUT_ADAPTER_H

#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

#ifdef __clang__
#define BN_ENUM __attribute__((enum_extensibility(open)))
#else
#define BN_ENUM
#endif

typedef enum BN_ENUM {
    BNAlignAuto, BNAlignFlexStart, BNAlignCenter, BNAlignFlexEnd, BNAlignStretch,
    BNAlignBaseline, BNAlignSpaceBetween, BNAlignSpaceAround, BNAlignSpaceEvenly
} BNAlign;
typedef enum BN_ENUM {
    BNJustifyFlexStart, BNJustifyCenter, BNJustifyFlexEnd, BNJustifySpaceBetween,
    BNJustifySpaceAround, BNJustifySpaceEvenly
} BNJustify;
typedef enum BN_ENUM {
    BNFlexDirectionColumn, BNFlexDirectionColumnReverse, BNFlexDirectionRow, BNFlexDirectionRowReverse
} BNFlexDirection;
typedef enum BN_ENUM {
    BNEdgeLeft, BNEdgeTop, BNEdgeRight, BNEdgeBottom, BNEdgeStart, BNEdgeEnd,
    BNEdgeHorizontal, BNEdgeVertical, BNEdgeAll
} BNEdge;
typedef enum BN_ENUM { BNGutterColumn, BNGutterRow, BNGutterAll } BNGutter;
typedef enum BN_ENUM { BNWrapNoWrap, BNWrapWrap, BNWrapWrapReverse } BNWrap;
typedef enum BN_ENUM { BNOverflowVisible, BNOverflowHidden, BNOverflowScroll } BNOverflow;
typedef enum BN_ENUM { BNPositionTypeStatic, BNPositionTypeRelative, BNPositionTypeAbsolute } BNPositionType;
typedef enum BN_ENUM { BNDisplayFlex, BNDisplayNone } BNDisplay;
typedef enum BN_ENUM { BNDirectionLTR } BNDirection;
typedef enum BN_ENUM { BNMeasureModeUndefined, BNMeasureModeExactly, BNMeasureModeAtMost } BNMeasureMode;

#undef BN_ENUM

typedef struct BNNode *BNNodeRef;
typedef const struct BNNode *BNNodeConstRef;
typedef struct { float width, height; } BNSize;
typedef BNSize (*BNMeasureFunc)(BNNodeConstRef, float, BNMeasureMode, float, BNMeasureMode);

BNNodeRef BNNodeNew(void);
void BNNodeFreeRecursive(BNNodeRef);
size_t BNNodeGetChildCount(BNNodeConstRef);
BNNodeRef BNNodeGetChild(BNNodeConstRef, size_t);
void BNNodeInsertChild(BNNodeRef, BNNodeRef, size_t);
void BNNodeSetContext(BNNodeRef, void *);
void *BNNodeGetContext(BNNodeConstRef);
void BNNodeSetMeasureFunc(BNNodeRef, BNMeasureFunc);
int BNNodeCalculateLayout(BNNodeRef, float, float, BNDirection);
int BNNodeCalculateCached(BNNodeRef, float, float, BNDirection, unsigned char *, size_t);
int BNNodeCalculateBatch(BNNodeRef, float, float, unsigned char *, size_t, float *, size_t);
int BNNodeCopyFrames(BNNodeConstRef, float *, size_t count);
float BNNodeLayoutGetLeft(BNNodeConstRef);
float BNNodeLayoutGetTop(BNNodeConstRef);
float BNNodeLayoutGetWidth(BNNodeConstRef);
float BNNodeLayoutGetHeight(BNNodeConstRef);
float BNNodeLayoutGetPadding(BNNodeConstRef, BNEdge);

void BNNodeStyleSetFlexDirection(BNNodeRef, BNFlexDirection);
void BNNodeStyleSetJustifyContent(BNNodeRef, BNJustify);
void BNNodeStyleSetAlignItems(BNNodeRef, BNAlign);
void BNNodeStyleSetAlignSelf(BNNodeRef, BNAlign);
void BNNodeStyleSetAlignContent(BNNodeRef, BNAlign);
void BNNodeStyleSetFlexWrap(BNNodeRef, BNWrap);
void BNNodeStyleSetPositionType(BNNodeRef, BNPositionType);
void BNNodeStyleSetDisplay(BNNodeRef, BNDisplay);
void BNNodeStyleSetOverflow(BNNodeRef, BNOverflow);
void BNNodeStyleSetGap(BNNodeRef, BNGutter, float);
void BNNodeStyleSetFlex(BNNodeRef, float);
void BNNodeStyleSetFlexGrow(BNNodeRef, float);
void BNNodeStyleSetFlexShrink(BNNodeRef, float);
void BNNodeStyleSetAspectRatio(BNNodeRef, float);

#define BN_DIMENSION(name) \
    void BNNodeStyleSet##name(BNNodeRef, float); \
    void BNNodeStyleSet##name##Percent(BNNodeRef, float)
BN_DIMENSION(Width);
BN_DIMENSION(Height);
BN_DIMENSION(MinWidth);
BN_DIMENSION(MinHeight);
BN_DIMENSION(MaxWidth);
BN_DIMENSION(MaxHeight);
BN_DIMENSION(FlexBasis);
#undef BN_DIMENSION

#define BN_INSET(name) \
    void BNNodeStyleSet##name(BNNodeRef, BNEdge, float); \
    void BNNodeStyleSet##name##Percent(BNNodeRef, BNEdge, float)
BN_INSET(Padding);
BN_INSET(Margin);
BN_INSET(Position);
#undef BN_INSET
void BNNodeStyleSetBorder(BNNodeRef, BNEdge, float);
void BNNodeStyleSetMarginAuto(BNNodeRef, BNEdge);

#ifdef __cplusplus
}
#endif
#endif
