package dev.bloodnative.tour;

import android.os.Bundle;
import android.text.TextUtils;
import android.view.View;
import android.view.ViewGroup;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityNodeInfo.AccessibilityAction;
import android.view.accessibility.AccessibilityNodeInfo.RangeInfo;
import android.widget.FrameLayout;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import org.json.JSONArray;
import org.json.JSONObject;
import dev.bloodnative.tour.Engine.Node;

final class Accessibility extends View.AccessibilityDelegate {
    private static final String ROLE = "accessibilityRole", STATE = "accessibilityState", VALUE = "accessibilityValue",
        ACTIONS = "accessibilityActions", HINT = "accessibilityHint";
    private static final String ROLE_DESCRIPTION = "AccessibilityNodeInfo.roleDescription";
    private static final int FIRST_CUSTOM_ACTION = 0x3f000000;
    private static final Map<String,Integer> actionIds = new HashMap<>();
    private static int customActions;

    static {
        actionIds.put("activate",AccessibilityAction.ACTION_CLICK.getId());
        actionIds.put("longpress",AccessibilityAction.ACTION_LONG_CLICK.getId());
        actionIds.put("increment",AccessibilityAction.ACTION_SCROLL_FORWARD.getId());
        actionIds.put("decrement",AccessibilityAction.ACTION_SCROLL_BACKWARD.getId());
        actionIds.put("expand",AccessibilityAction.ACTION_EXPAND.getId());
        actionIds.put("collapse",AccessibilityAction.ACTION_COLLAPSE.getId());
    }

    private final View view;
    private final Node node;
    private final Consumer<String> choose;
    private String told = "", toldState = "";
    private boolean wasSelected;

    Accessibility(View view, Node node, Consumer<String> choose) {
        this.view = view;
        this.node = node;
        this.choose = choose;
    }

    void update() {
        view.setContentDescription(label());
        if (view.getClass() == FrameLayout.class) {
            view.setFocusable(Boolean.TRUE.equals(node.props.get("accessible")) ? View.FOCUSABLE : View.FOCUSABLE_AUTO);
        }
        StringBuilder next = new StringBuilder();
        for (String key : new String[]{ROLE,STATE,VALUE,ACTIONS,HINT}) {
            Object prop = node.props.get(key);
            if (prop != null) next.append(key).append(prop);
        }
        if (next.toString().equals(told)) return;
        told = next.toString();
        view.setAccessibilityDelegate(told.isEmpty() ? null : this);
        view.sendAccessibilityEvent(AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED);
        announceState();
    }

    private void announceState() {
        JSONObject state = object(STATE);
        String next = state == null ? "" : state.toString();
        boolean selected = state != null && state.optBoolean("selected");
        if (!next.equals(toldState) && view.isAccessibilityFocused()) {
            if (wasSelected && !selected) view.announceForAccessibility("unselected");
            view.sendAccessibilityEvent(AccessibilityEvent.TYPE_VIEW_CLICKED);
        }
        toldState = next;
        wasSelected = selected;
    }

    private JSONObject object(String key) {
        Object prop = node.props.get(key);
        return prop instanceof JSONObject ? (JSONObject)prop : null;
    }

    private List<JSONObject> actions() {
        List<JSONObject> actions = new ArrayList<>();
        Object prop = node.props.get(ACTIONS);
        if (!(prop instanceof JSONArray)) return actions;
        JSONArray list = (JSONArray)prop;
        for (int i = 0; i < list.length(); i++) {
            JSONObject action = list.optJSONObject(i);
            if (action != null && action.has("name")) actions.add(action);
        }
        return actions;
    }

    private static int actionId(String name) {
        return actionIds.computeIfAbsent(name,key -> FIRST_CUSTOM_ACTION + customActions++);
    }

    private String label() {
        List<String> parts = new ArrayList<>();
        Object label = node.props.get("accessibilityLabel");
        if (label instanceof String) parts.add((String)label);
        JSONObject state = object(STATE);
        if (state != null && "mixed".equals(state.optString("checked"))) parts.add("mixed");
        JSONObject value = object(VALUE);
        if (value != null && value.has("text")) parts.add(value.optString("text"));
        return parts.isEmpty() ? null : TextUtils.join(", ",parts);
    }

    private RangeInfo range() {
        JSONObject value = object(VALUE);
        if (value == null || !value.has("min") || !value.has("max") || !value.has("now")) return null;
        int min = value.optInt("min"), max = value.optInt("max"), now = value.optInt("now");
        return max > min && now >= min && now <= max ? RangeInfo.obtain(RangeInfo.RANGE_TYPE_INT,min,max,now) : null;
    }

    private static CharSequence spoken(View view) {
        if (!TextUtils.isEmpty(view.getContentDescription())) return view.getContentDescription();
        if (view instanceof TextView) return ((TextView)view).getText();
        List<CharSequence> parts = new ArrayList<>();
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup)view;
            for (int i = 0; i < group.getChildCount(); i++) {
                View child = group.getChildAt(i);
                if (child.getVisibility() != View.VISIBLE || child.isFocusable()) continue;
                CharSequence words = spoken(child);
                if (!TextUtils.isEmpty(words)) parts.add(words);
            }
        }
        return TextUtils.join(", ",parts);
    }

    private static void role(AccessibilityNodeInfo info, String role) {
        String kind = "android.view.View", words = null;
        switch (role) {
            case "button": kind = "android.widget.Button"; info.setClickable(true); break;
            case "image": kind = "android.widget.ImageView"; words = "Image"; break;
            case "checkbox": kind = "android.widget.CheckBox"; break;
            case "radio": kind = "android.widget.RadioButton"; break;
            case "switch": kind = "android.widget.Switch"; break;
            case "header": info.setHeading(true); break;
            case "link": words = "Link"; break;
            case "tab": words = "Tab"; break;
            case "progressbar": words = "Progress Bar"; break;
            default: return;
        }
        info.setClassName(kind);
        if (words != null) info.getExtras().putCharSequence(ROLE_DESCRIPTION,words);
    }

    @Override public void onInitializeAccessibilityNodeInfo(View host, AccessibilityNodeInfo info) {
        super.onInitializeAccessibilityNodeInfo(host,info);
        Object role = node.props.get(ROLE), hint = node.props.get(HINT);
        if (role instanceof String) role(info,(String)role);
        if (hint instanceof String) info.setTooltipText((String)hint);
        JSONObject state = object(STATE);
        if (state != null) {
            if (state.has("selected")) info.setSelected(state.optBoolean("selected"));
            if (state.has("disabled")) info.setEnabled(!state.optBoolean("disabled"));
            if (state.has("checked") && !"mixed".equals(state.optString("checked"))) {
                info.setCheckable(true);
                info.setChecked(state.optBoolean("checked"));
            }
        }
        List<JSONObject> actions = actions();
        for (JSONObject action : actions) {
            info.addAction(new AccessibilityAction(actionId(action.optString("name")),action.optString("label")));
        }
        RangeInfo range = range();
        if (range != null) info.setRangeInfo(range);
        boolean silent = TextUtils.isEmpty(info.getContentDescription()) && TextUtils.isEmpty(info.getText());
        if (silent && (role != null || state != null || !actions.isEmpty())) info.setContentDescription(spoken(host));
    }

    @Override public void onInitializeAccessibilityEvent(View host, AccessibilityEvent event) {
        super.onInitializeAccessibilityEvent(host,event);
        JSONObject value = object(VALUE);
        if (value == null || range() == null) return;
        long span = (long)value.optInt("max") - value.optInt("min");
        event.setItemCount((int)Math.min(Integer.MAX_VALUE,span));
        event.setCurrentItemIndex(value.optInt("now"));
    }

    @Override public boolean performAccessibilityAction(View host, int id, Bundle args) {
        for (JSONObject action : actions()) {
            String name = action.optString("name");
            if (actionId(name) != id) continue;
            choose.accept(name);
            return true;
        }
        return super.performAccessibilityAction(host,id,args);
    }
}
