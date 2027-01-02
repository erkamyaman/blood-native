package dev.bloodnative.tour;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Context;
import android.graphics.RectF;
import android.graphics.SurfaceTexture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import android.os.Bundle;
import android.text.InputType;
import android.text.method.PasswordTransformationMethod;
import android.view.*;
import android.view.accessibility.*;
import android.widget.*;
import java.util.*;
import java.util.function.Consumer;
import org.json.JSONArray;
import org.json.JSONObject;
import dev.bloodnative.tour.Engine.Node;

final class Engine {
    static final class Node {
        final int id;
        final String kind;
        final Map<String,Object> props = new HashMap<>();
        final List<Node> children = new ArrayList<>();
        Node(int id, String kind) { this.id=id; this.kind=kind; }
    }
    interface Command { void command(int id, String method, JSONArray args); }
    interface Measure { RectF measure(int id); }
    Measure onMeasure;
    Command onCommand;
    List<Node> roots = new ArrayList<>();
    List<Node> paintChanges;
    Set<Node> updates;
    int drags, touches;
    final List<String> actions = new ArrayList<>();
    final CountDownLatch frame = new CountDownLatch(1), missing = new CountDownLatch(1);
    boolean back() { return false; }
    void step(String event, int id, Map<String,Object> args) {
        if ("topFirstFrameRender".equals(event)) frame.countDown();
        if ("topMissing".equals(event) && Boolean.TRUE.equals(args.get("retry"))) missing.countDown();
        if ("topScrollBeginDrag".equals(event)) drags++;
        if ("topTouchStart".equals(event)) touches++;
        if ("topAccessibilityAction".equals(event)) actions.add(id + ":" + args.get("actionName"));
    }
}

final class BloodLayout {
    static long create() { return 1; }
    static int frees, frameCount;
    static void free(long root) { frees++; }
    static void add(long parent,long child) {}
    static void style(long node,String key,String value) {
        if (key.equals("badStyle")) throw new IllegalArgumentException("badStyle");
    }
    static int layouts;
    static boolean failLayout;
    static boolean layout(long root,float width,float height,java.nio.ByteBuffer cache) { layouts++; return !failLayout; }
    static int batches, shift;
    static boolean solvePixels(long root,float width,float height,java.nio.ByteBuffer cache,int[] out,int count,float density) {
        if (!layout(root,width,height,cache)) return false;
        batches++;
        for (int i=0; i<count; i++) {
            out[i*4] = Math.round((i>1 ? shift : 0)*density);
            out[i*4+1] = 0;
            out[i*4+2] = Math.round((i>1 ? 40-shift : 100)*density);
            out[i*4+3] = Math.round(100*density);
        }
        return true;
    }
    static boolean frames(long root,float[] out,int count) {
        frameCount = count;
        for (int i=0; i<count; i++) out[8*i+2] = out[8*i+3] = 100;
        return true;
    }
    static void measure(long node,View view) {}
}

final class CameraView extends View {
    Runnable failure;
    Consumer<String> onCode;
    boolean closed;
    void close() { closed = true; }
    void configure(String facing,boolean enabled) {}
    CameraView(Context context) { super(context); }
}

final class LiquidView extends View {
    LiquidView(Context context) { super(context); }
}

public final class RenderTests extends Instrumentation {
    @Override public void onCreate(Bundle args) { super.onCreate(args); start(); }

    @Override public void onStart() {
        Bundle result = new Bundle();
        runOnMainSync(() -> {
            try { check(); checkReaders(); }
            catch (Throwable error) { result.putString("error",android.util.Log.getStackTraceString(error)); }
        });
        Context context = getTargetContext();
        if (!result.containsKey("error") && context.getResources().getIdentifier("drip","raw",context.getPackageName()) != 0) {
            try { checkMedia3(context); result.putString("media","ExoPlayer rendered drip.mp4 and reported missing media"); }
            catch (Throwable error) { result.putString("error",android.util.Log.getStackTraceString(error)); }
        }
        finish(result.containsKey("error") ? Activity.RESULT_CANCELED : Activity.RESULT_OK,result);
    }

    private static void swipe(View view,boolean horizontal) {
        long start=android.os.SystemClock.uptimeMillis();
        int[] actions={MotionEvent.ACTION_DOWN,MotionEvent.ACTION_MOVE,MotionEvent.ACTION_MOVE,MotionEvent.ACTION_MOVE,MotionEvent.ACTION_UP};
        for (int i=0;i<actions.length;i++) {
            float pos=185-i*40;
            MotionEvent e=MotionEvent.obtain(start,start+i*18,actions[i],horizontal?pos:80,horizontal?80:pos,0);
            view.dispatchTouchEvent(e);
            e.recycle();
        }
    }

    private void require(boolean condition,String label) {
        if (!condition) throw new AssertionError(label);
    }

    private static class Player implements Renderer.Playback {
        int operations;
        boolean playing, looping, released;
        public void prepare(Context context,android.net.Uri uri,Surface surface,Runnable ready,Runnable failed,Runnable ended) {}
        public void play(boolean enabled) { operations++; playing = enabled; }
        public void loop(boolean enabled) { operations++; looping = enabled; }
        public void release() { released = true; }
    }

    private void checkMedia3(Context context) throws InterruptedException {
        Engine engine = new Engine();
        Node video = new Node(1,"ExpoVideo");
        engine.roots.add(video);
        String raw = "android.resource://" + context.getPackageName() + "/raw/";
        video.props.put("player","[[{\"uri\":\""+raw+"drip\"}]]");
        Renderer.Film[] current = new Renderer.Film[1];
        SurfaceTexture texture = new SurfaceTexture(false);
        try {
            runOnMainSync(() -> {
                FrameLayout host = new FrameLayout(context);
                Renderer renderer = new Renderer(host,engine);
                renderer.render();
                Renderer.Film film = (Renderer.Film)host.getChildAt(0);
                current[0] = film;
                engine.onCommand.command(1,"player.loop",new JSONArray().put(true));
                engine.onCommand.command(1,"player.play",new JSONArray());
                film.onSurfaceTextureAvailable(texture,100,100);
            });
            require(engine.frame.await(15,TimeUnit.SECONDS),"ExoPlayer did not render the first frame");
            boolean[] selected = new boolean[1];
            runOnMainSync(() -> {
                Renderer.Film film = current[0];
                selected[0] = film.player != null && film.player.getClass().getSimpleName().equals("Media3Playback");
                engine.onCommand.command(1,"player.pause",new JSONArray());
                film.onSurfaceTextureDestroyed(texture);
                film.load("[[{\"uri\":\""+raw+"missing\"}]]");
                film.onSurfaceTextureAvailable(texture,100,100);
            });
            require(selected[0],"Media3 build fell back to system playback");
            require(engine.missing.await(15,TimeUnit.SECONDS),"missing media did not offer retry");
            require(current[0].player == null,"failed player retained");
        } finally {
            runOnMainSync(() -> { if (current[0] != null) current[0].release(); });
            texture.release();
        }
    }

    private void checkLeafLayout() {
        Engine engine = new Engine();
        FrameLayout host = new FrameLayout(getTargetContext());
        Renderer renderer = new Renderer(host,engine);
        Node parent = new Node(20,"View"), row = new Node(21,"View");
        parent.children.add(row);
        row.children.add(new Node(22,"View"));
        row.children.add(new Node(23,"View"));
        engine.roots.add(parent);
        float density = host.getResources().getDisplayMetrics().density;
        int spec = View.MeasureSpec.makeMeasureSpec(800,View.MeasureSpec.EXACTLY);
        int batches = BloodLayout.batches;
        for (int shift : new int[]{0,12,5,0}) {
            BloodLayout.shift=shift;
            renderer.render();
            require(BloodLayout.batches==++batches,"batch unmeasured views");
            require(host.isLayoutRequested(),"leaf change must reach host");
            host.measure(spec,spec);
            host.layout(0,0,800,800);
            FrameLayout box = (FrameLayout)host.getChildAt(0);
            FrameLayout container = (FrameLayout)box.getChildAt(0);
            for (int i=0; i<2; i++) {
                View leaf = container.getChildAt(i);
                require(leaf.getLeft()==Math.round(shift*density) &&
                        leaf.getWidth()==Math.round((40-shift)*density),"stale child geometry");
            }
        }
        for (int i=0; i<20; i++) {
            Node next = new Node(100+3*i,"View");
            next.children.add(new Node(101+3*i,"View"));
            next.children.add(new Node(102+3*i,"View"));
            parent.children.add(next);
        }
        for (int shift : new int[]{0,9,0}) {
            BloodLayout.shift=shift;
            renderer.render();
            require(BloodLayout.batches==++batches,"batch all placement groups together");
            host.measure(spec,spec);
            host.layout(0,0,800,800);
            FrameLayout box = (FrameLayout)host.getChildAt(0);
            for (int i=0; i<parent.children.size(); i++) {
                FrameLayout group = (FrameLayout)box.getChildAt(i);
                for (int j=0; j<2; j++) {
                    View leaf = group.getChildAt(j);
                    require(leaf.getLeft()==Math.round(shift*density) &&
                            leaf.getWidth()==Math.round((40-shift)*density),"changed sibling across placement groups");
                }
            }
        }
        parent.children.subList(1,parent.children.size()).clear();
        row.props.put("onLayout",true);
        renderer.render();
        require(BloodLayout.batches==batches,"preserve logical event coordinates");
        row.props.clear();
        renderer.render();
        require(BloodLayout.batches==batches+1,"restore batch after listener removal");
    }

    private void check() throws Exception {
        checkLeafLayout();
        BloodLayout.frees=0;
        WindowInsets[] insets = { null };
        FrameLayout root = new FrameLayout(getTargetContext()) {
            @Override public WindowInsets getRootWindowInsets() { return insets[0]; }
        };
        Engine engine = new Engine();
        Renderer renderer = new Renderer(root,engine);
        Node screen = new Node(1,"View"), header = new Node(2,"RNSScreenStackHeaderConfig");
        Node first = new Node(3,"View"), second = new Node(4,"View"), field = new Node(5,"AndroidTextInput");
        engine.roots.add(screen);
        Collections.addAll(screen.children,header,first,second,field);
        first.props.put("backgroundColor",android.graphics.Color.RED);
        field.props.put("secureTextEntry",true);
        first.props.put("badStyle",1f);
        try {
            renderer.render();
            throw new AssertionError("Expected failed build");
        } catch (IllegalArgumentException error) {
            require("badStyle".equals(error.getMessage()) && BloodLayout.frees==2,"release child and parent");
        }
        first.props.remove("badStyle");
        renderer.render();
        require(BloodLayout.frameCount==4,"clear failed build and skip header");
        FrameLayout box = (FrameLayout)root.getChildAt(0);
        View a = box.getChildAt(0), b = box.getChildAt(1);
        EditText text = (EditText)box.getChildAt(2);
        Node paragraph = new Node(900,"Paragraph"), raw = new Node(901,"RawText");
        raw.props.put("text","Old title");
        paragraph.children.add(raw);
        screen.children.add(paragraph);
        renderer.render();
        TextView label = (TextView)box.getChildAt(3);
        engine.updates = Collections.singleton(raw);
        for (String value : new String[]{"New value","Old title"}) {
            raw.props.put("text",value);
            renderer.render();
            require(value.contentEquals(label.getText()),"retained paragraph must reflect raw text edits");
        }
        engine.updates = null;
        screen.children.remove(paragraph);
        renderer.render();
        screen.props.put("stackPresentation","formSheet");
        renderer.render();
        require(box.getBackground()!=null,"sheet has a surface");
        screen.props.put("opacity",0.5f);
        engine.paintChanges = Collections.singletonList(screen);
        renderer.render();
        require(box.getBackground()!=null && box.getAlpha()==0.5f,"keep sheet surface on opacity update");
        screen.props.clear();
        engine.paintChanges = null;
        renderer.render();
        require(box.getBackground()==null && box.getAlpha()==1f,"restore plain screen");
        Object original = a.getBackground();
        first.props.put("backgroundColor",android.graphics.Color.BLUE);
        first.props.put("opacity",0.5f);
        engine.paintChanges = Collections.singletonList(first);
        renderer.render();
        require(a.getBackground()==original && a.getAlpha()==0.5f,"repaint in place");
        require(((android.graphics.drawable.GradientDrawable)a.getBackground()).getColor().getDefaultColor()==android.graphics.Color.BLUE,"repaint color");
        if (android.os.Build.VERSION.SDK_INT >= 29) {
            int layouts = BloodLayout.layouts;
            insets[0] = new WindowInsets.Builder().setSystemWindowInsets(android.graphics.Insets.of(0,40,0,64)).build();
            renderer.render();
            require(BloodLayout.layouts > layouts, "inset change requires layout");
            layouts = BloodLayout.layouts;
            renderer.render();
            require(BloodLayout.layouts == layouts, "unchanged insets allow repaint");
            insets[0] = null;
            renderer.render();
            require(BloodLayout.layouts > layouts, "inset removal requires layout");
        }
        first.props.clear();
        renderer.render();
        require(a.getBackground()==null && a.getAlpha()==1f,"undo paint");
        engine.paintChanges = null;
        require(text.getTransformationMethod() instanceof PasswordTransformationMethod,"password mask");
        require((text.getInputType() & InputType.TYPE_MASK_VARIATION)==InputType.TYPE_TEXT_VARIATION_PASSWORD,"password keyboard");
        require(box.getChildAt(3)==box.getTag(),"header on top");
        field.props.remove("secureTextEntry");
        header.props.put("hidden",true);
        screen.children.add(1,new Node(6,"View"));
        renderer.render();
        require(!(text.getTransformationMethod() instanceof PasswordTransformationMethod),"clear password mask");
        require(box.getChildCount()==4 && box.getTag()==null,"hidden header");
        require(box.getChildAt(1)==a && box.getChildAt(2)==b,"background before retained cards");
        header.props.remove("hidden");
        Collections.swap(screen.children,2,3);
        renderer.render();
        require(box.getChildAt(1)==b && box.getChildAt(2)==a,"reorder retained cards");
        require(box.getChildAt(4)==box.getTag() && box.getTag()!=null,"restore header");
        text.setPadding(7,8,9,10);
        BloodLayout.failLayout = true;
        renderer.render();
        require(text.getPaddingLeft()==7 && text.getPaddingTop()==8 && text.getPaddingRight()==9 && text.getPaddingBottom()==10,"keep padding on failed layout");
        BloodLayout.failLayout = false;
        renderer.render();
        require(text.getPaddingLeft()==0,"restore placement after layout succeeds");
        require(text.requestFocus(),"focus retained field");
        screen.children.remove(first);
        screen.children.remove(second);
        screen.children.remove(1);
        renderer.render();
        require(box.getChildAt(0)==text && text.hasFocus(),"keep focus after removing earlier siblings");
        for (boolean horizontal:new boolean[]{false,true}) {
            engine.roots.clear();
            Node scroll = new Node(8,horizontal?"AndroidHorizontalScrollView":"ScrollView");
            scroll.children.add(new Node(9,"View"));
            engine.roots.add(scroll);
            renderer.render();
            FrameLayout view = (FrameLayout)root.getChildAt(0);
            int spec = View.MeasureSpec.makeMeasureSpec(200,View.MeasureSpec.EXACTLY);
            // An empty content box still reserves scroll space for trailing
            // padding, e.g. the navigation bar inset or virtualized rows.
            View content = view.getChildAt(0);
            content.setLayoutParams(new FrameLayout.LayoutParams(horizontal ? 900 : 200,horizontal ? 200 : 900));
            view.measure(spec,spec);
            view.layout(0,0,200,200);
            require((horizontal ? content.getWidth() : content.getHeight())==900,"lost scroll content extent");
            engine.drags = 0;
            view.scrollTo(60,60);
            require(engine.drags==0,"programmatic scroll");
            for (int count=1;count<=2;count++) {
                swipe(view,horizontal);
                require(engine.drags==count,"one event per drag");
            }
            int rest=horizontal?view.getScrollX():view.getScrollY();
            engine.drags=0;
            scroll.props.put("scrollEnabled",false);
            swipe(view,horizontal);
            require(engine.drags==0 && (horizontal?view.getScrollX():view.getScrollY())==rest,"scrolled while a grip holds it");
            scroll.props.remove("scrollEnabled");
            view.scrollTo(0,0);
            swipe(view,horizontal);
            require(engine.drags==1,"scrolls again after a grip");
        }
        engine.roots.clear();
        engine.roots.add(new Node(10,"ExpoVideo"));
        renderer.render();
        Renderer.Film film = (Renderer.Film)root.getChildAt(0);
        Player player = new Player();
        film.player = player;
        engine.onCommand.command(10,"player.play",new JSONArray());
        engine.onCommand.command(10,"player.pause",new JSONArray());
        engine.onCommand.command(10,"player.loop",new JSONArray().put(true));
        require(player.operations==0,"player preparing");
        film.prepared = true;
        engine.onCommand.command(10,"player.play",new JSONArray());
        require(player.operations==1 && player.playing,"player prepared");
        renderer.foreground(false);
        require(!player.playing,"player continued in background");
        renderer.foreground(true);
        require(player.playing,"active playback did not resume");
        engine.onCommand.command(10,"player.loop",new JSONArray().put(false));
        film.ended(film.generation - 1);
        require(film.playing,"old completion stopped the current video");
        film.ended(film.generation);
        renderer.foreground(false);
        renderer.foreground(true);
        require(!player.playing,"completed video restarted on return");
        engine.onCommand.command(10,"player.play",new JSONArray());
        require(player.playing,"explicit replay ignored after completion");
        engine.onCommand.command(10,"player.pause",new JSONArray());
        engine.onCommand.command(10,"player.loop",new JSONArray().put(true));
        renderer.foreground(false);
        renderer.foreground(true);
        require(!player.playing && player.looping,"paused loop resumed");
        renderer.stopMedia();
        renderer.stopMedia();
        require(film.player == null && player.released, "video survived engine failure");
        require(((TextureView) film).getSurfaceTextureListener() == null, "video restart after failure");
        engine.roots.clear();
        engine.roots.add(new Node(11,"ExpoCamera"));
        renderer.render();
        CameraView camera = (CameraView)root.getChildAt(0);
        renderer.stopMedia();
        renderer.stopMedia();
        require(camera.closed, "camera survived engine failure");
        engine.roots.clear();
        Node stack = new Node(12,"RNSScreenStack");
        stack.children.add(new Node(13,"RNSScreen"));
        stack.children.add(new Node(14,"RNSScreen"));
        engine.roots.add(stack);
        renderer.render();
        ViewGroup screens = (ViewGroup)root.getChildAt(0);
        View menu = screens.getChildAt(0);
        require(menu.getImportantForAccessibility() == View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS,"covered menu still accessible");
        require(screens.getChildAt(1).getImportantForAccessibility() == View.IMPORTANT_FOR_ACCESSIBILITY_AUTO,"top screen hidden");
        stack.children.get(1).props.put("sheetLargestUndimmedDetent",0f);
        renderer.render();
        require(menu.getImportantForAccessibility() == View.IMPORTANT_FOR_ACCESSIBILITY_AUTO,"nonmodal sheet hid menu");
        stack.children.remove(1);
        renderer.render();
        require(menu.getImportantForAccessibility() == View.IMPORTANT_FOR_ACCESSIBILITY_AUTO,"menu inaccessible after back");
        engine.roots.clear();
        renderer.render();
    }

    private static final String[] READER_PROPS = {"accessible","accessibilityLabel","accessibilityHint","accessibilityRole",
        "accessibilityState","accessibilityValue","accessibilityActions"};

    private static CharSequence roleWords(AccessibilityNodeInfo info) {
        return info.getExtras().getCharSequence("AccessibilityNodeInfo.roleDescription");
    }

    private static int customAction(AccessibilityNodeInfo info, String label) {
        for (AccessibilityNodeInfo.AccessibilityAction action : info.getActionList()) {
            if (label.contentEquals(action.getLabel() == null ? "" : action.getLabel())) return action.getId();
        }
        return 0;
    }

    private void checkReaders() throws Exception {
        FrameLayout root = new FrameLayout(getTargetContext());
        Engine engine = new Engine();
        Renderer renderer = new Renderer(root,engine);
        Node card = new Node(50,"View"), title = new Node(51,"Paragraph"), raw = new Node(52,"RawText");
        Node note = new Node(53,"Paragraph"), more = new Node(54,"RawText"), inner = new Node(55,"View");
        raw.props.put("text","Ada");
        more.props.put("text","Lovelace");
        title.children.add(raw);
        note.children.add(more);
        inner.props.put("accessible",true);
        inner.props.put("accessibilityLabel","Call");
        Collections.addAll(card.children,title,note,inner);
        engine.roots.add(card);
        renderer.render();
        View view = root.getChildAt(0);
        AccessibilityNodeInfo plain = view.createAccessibilityNodeInfo();
        checkRoles(renderer,card,view,plain);
        checkStates(renderer,engine,card,view);
        checkValues(renderer,card,view);
        checkActions(renderer,engine,card,view);
        checkReaderUndo(renderer,card,view,plain);
        checkInnerActions(renderer,engine,card,inner,view);
        Node toggle = new Node(56,"AndroidSwitch");
        toggle.props.put("on",true);
        toggle.props.put("accessible",true);
        toggle.props.put("accessibilityRole","switch");
        toggle.props.put("accessibilityLabel","News");
        engine.roots.clear();
        engine.roots.add(toggle);
        renderer.render();
        View control = root.getChildAt(0);
        AccessibilityNodeInfo info = control.createAccessibilityNodeInfo();
        require(info.isCheckable() && info.isChecked() && "News".contentEquals(control.getContentDescription()),"switch keeps its own state");
        engine.roots.clear();
        renderer.render();
    }

    private void checkRoles(Renderer renderer,Node card,View view,AccessibilityNodeInfo plain) {
        String[][] roles = {
            {"button","android.widget.Button",null}, {"link","android.view.View","Link"},
            {"header","android.view.View",null}, {"image","android.widget.ImageView","Image"},
            {"switch","android.widget.Switch",null}, {"checkbox","android.widget.CheckBox",null},
            {"tab","android.view.View","Tab"}, {"radio","android.widget.RadioButton",null},
            {"progressbar","android.view.View","Progress Bar"}
        };
        for (String[] role : roles) {
            card.props.put("accessibilityRole",role[0]);
            renderer.render();
            AccessibilityNodeInfo info = view.createAccessibilityNodeInfo();
            require(role[1].contentEquals(info.getClassName()),role[0] + " class");
            require(Objects.equals(role[2],roleWords(info)),role[0] + " words");
            require(info.isHeading() == role[0].equals("header"),role[0] + " heading");
            require(info.isClickable() == role[0].equals("button"),role[0] + " clickable");
            require("Ada, Lovelace".contentEquals(info.getContentDescription()),role[0] + " speaks its own texts only");
        }
        card.props.put("accessibilityHint","Opens the page");
        card.props.put("accessible",true);
        card.props.put("accessibilityLabel","Ada, 36");
        renderer.render();
        AccessibilityNodeInfo info = view.createAccessibilityNodeInfo();
        require("Opens the page".contentEquals(info.getTooltipText()),"hint");
        require(view.isFocusable(),"accessible view takes focus");
        require("Ada, 36".contentEquals(view.getContentDescription()),"label wins over texts");
        for (String prop : READER_PROPS) card.props.remove(prop);
        renderer.render();
        require(!view.isFocusable() && Objects.equals(plain.getClassName(),view.createAccessibilityNodeInfo().getClassName()),"role goes away");
    }

    private void checkStates(Renderer renderer,Engine engine,Node card,View view) throws Exception {
        for (boolean on : new boolean[]{true,false}) {
            card.props.put("accessibilityState",new JSONObject().put("selected",on).put("disabled",on).put("checked",on));
            renderer.render();
            AccessibilityNodeInfo info = view.createAccessibilityNodeInfo();
            require(info.isSelected() == on,"selected " + on);
            require(info.isEnabled() != on,"disabled " + on);
            require(info.isCheckable() && info.isChecked() == on,"checked " + on);
            engine.touches = 0;
            long now = android.os.SystemClock.uptimeMillis();
            MotionEvent down = MotionEvent.obtain(now,now,MotionEvent.ACTION_DOWN,1,1,0);
            view.dispatchTouchEvent(down);
            down.recycle();
            require(engine.touches == 1,"touch reaches Blood when disabled is " + on);
        }
        card.props.put("accessibilityState",new JSONObject().put("checked","mixed"));
        renderer.render();
        require(view.getContentDescription().toString().contains("mixed"),"mixed state is spoken");
        card.props.put("accessibilityState",new JSONObject().put("selected",true));
        renderer.render();
        require(!view.createAccessibilityNodeInfo().isCheckable(),"only the states that were sent");
        card.props.remove("accessibilityState");
        renderer.render();
        require(!view.createAccessibilityNodeInfo().isSelected(),"state goes away");
    }

    private void checkValues(Renderer renderer,Node card,View view) throws Exception {
        card.props.put("accessibilityLabel","Volume");
        card.props.put("accessibilityValue",new JSONObject().put("min",-10).put("max",50).put("now",5));
        renderer.render();
        AccessibilityNodeInfo info = view.createAccessibilityNodeInfo();
        AccessibilityNodeInfo.RangeInfo range = info.getRangeInfo();
        require(range != null && range.getMin() == -10 && range.getMax() == 50 && range.getCurrent() == 5,"range");
        require("Volume".contentEquals(view.getContentDescription()),"value without words");
        AccessibilityEvent event = AccessibilityEvent.obtain(AccessibilityEvent.TYPE_VIEW_SELECTED);
        view.onInitializeAccessibilityEvent(event);
        require(event.getItemCount() == 60 && event.getCurrentItemIndex() == 5,"range in events");
        card.props.put("accessibilityValue",new JSONObject().put("min",0).put("max",20000001).put("now",16777217));
        renderer.render();
        view.onInitializeAccessibilityEvent(event);
        require(event.getItemCount() == 20000001 && event.getCurrentItemIndex() == 16777217,"integer range precision");
        card.props.put("accessibilityValue",new JSONObject().put("min",0).put("max",10).put("now",3).put("text","3 stars"));
        renderer.render();
        require("Volume, 3 stars".contentEquals(view.getContentDescription()),"value words follow the label");
        card.props.put("accessibilityValue",new JSONObject().put("min",0).put("max",10).put("now",11));
        renderer.render();
        require(view.createAccessibilityNodeInfo().getRangeInfo() == null,"value outside its range");
        card.props.remove("accessibilityValue");
        renderer.render();
        require(view.createAccessibilityNodeInfo().getRangeInfo() == null && "Volume".contentEquals(view.getContentDescription()),"value goes away");
    }

    private void checkActions(Renderer renderer,Engine engine,Node card,View view) throws Exception {
        JSONArray list = new JSONArray().put(new JSONObject().put("name","save").put("label","Save it"))
            .put(new JSONObject().put("name","activate").put("label","Open"));
        card.props.put("accessibilityActions",list);
        renderer.render();
        AccessibilityNodeInfo info = view.createAccessibilityNodeInfo();
        int save = customAction(info,"Save it");
        require(save != 0 && customAction(info,"Open") == AccessibilityNodeInfo.ACTION_CLICK,"actions are offered");
        require(view.performAccessibilityAction(save,null),"custom action is taken");
        require(view.performAccessibilityAction(AccessibilityNodeInfo.ACTION_CLICK,null),"standard action is taken");
        require(engine.actions.equals(Arrays.asList("50:save","50:activate")),"one event per action");
        card.props.put("accessibilityActions",new JSONArray().put(new JSONObject().put("name","save").put("label","Saved")));
        renderer.render();
        info = view.createAccessibilityNodeInfo();
        require(customAction(info,"Saved") == save && customAction(info,"Open") == 0,"changed actions");
        engine.actions.clear();
        card.props.put("accessibilityActions",new JSONArray());
        renderer.render();
        require(customAction(view.createAccessibilityNodeInfo(),"Saved") == 0,"actions go away");
        require(!view.performAccessibilityAction(save,null) && engine.actions.isEmpty(),"old action is refused");
        card.props.remove("accessibilityActions");
    }

    private void checkInnerActions(Renderer renderer,Engine engine,Node card,Node inner,View view) throws Exception {
        View child = ((ViewGroup)view).getChildAt(2);
        card.props.put("accessibilityLabel","Card");
        inner.props.remove("accessibilityLabel");
        inner.props.put("accessible",true);
        inner.props.put("accessibilityActions",new JSONArray().put(new JSONObject().put("name","open").put("label","Open")));
        renderer.render();
        AccessibilityNodeInfo info = view.createAccessibilityNodeInfo();
        require("Card".contentEquals(view.getContentDescription()),"parent keeps its label");
        require(!view.isFocusable() && !info.isFocusable() && !info.isClickable(),"labelled parent does not group an action inside");
        require(customAction(info,"Open") == 0,"parent does not offer the action inside");
        int open = customAction(child.createAccessibilityNodeInfo(),"Open");
        require(child.isFocusable() && open != 0,"action inside a labelled view is in reach");
        engine.actions.clear();
        require(child.performAccessibilityAction(open,null) && engine.actions.equals(Arrays.asList("55:open")),"action inside is taken by its own view");
        card.props.put("accessible",true);
        inner.props.remove("accessible");
        inner.props.put("accessibilityActions",new JSONArray());
        renderer.render();
        require(view.isFocusable() && !child.isFocusable(),"parent groups again when the action is gone");
        card.props.clear();
        inner.props.clear();
        renderer.render();
    }

    private void checkReaderUndo(Renderer renderer,Node card,View view,AccessibilityNodeInfo plain) throws Exception {
        Object[] values = {true,"Ada","Opens","button",new JSONObject().put("checked",true).put("disabled",true),
            new JSONObject().put("min",0).put("max",2).put("now",1).put("text","half"),
            new JSONArray().put(new JSONObject().put("name","save").put("label","Save"))};
        for (int i = 0; i < READER_PROPS.length; i++) card.props.put(READER_PROPS[i],values[i]);
        renderer.render();
        require(!plain.toString().equals(view.createAccessibilityNodeInfo().toString()),"all props are told");
        for (String prop : READER_PROPS) card.props.remove(prop);
        renderer.render();
        require(plain.toString().equals(view.createAccessibilityNodeInfo().toString()),"all props go away");
        require(view.getContentDescription() == null && !view.isFocusable(),"view is plain again");
    }
}
