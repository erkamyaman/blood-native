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
import android.widget.*;
import java.util.*;
import java.util.function.Consumer;
import org.json.JSONArray;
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
    int drags;
    final CountDownLatch frame = new CountDownLatch(1), missing = new CountDownLatch(1);
    boolean back() { return false; }
    void step(String event, int id, Map<String,Object> args) {
        if ("topFirstFrameRender".equals(event)) frame.countDown();
        if ("topMissing".equals(event) && Boolean.TRUE.equals(args.get("retry"))) missing.countDown();
        if ("topScrollBeginDrag".equals(event)) drags++;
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
            try { check(); }
            catch (Throwable error) { result.putString("error",android.util.Log.getStackTraceString(error)); }
        });
        Context context = getTargetContext();
        if (!result.containsKey("error") && context.getResources().getIdentifier("drip","raw",context.getPackageName()) != 0) {
            try { checkMedia3(context); result.putString("media","ExoPlayer rendered drip.mp4 and reported missing media"); }
            catch (Throwable error) { result.putString("error",android.util.Log.getStackTraceString(error)); }
        }
        finish(result.containsKey("error") ? Activity.RESULT_CANCELED : Activity.RESULT_OK,result);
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
                long start=android.os.SystemClock.uptimeMillis();
                int i=0;
                for (int action:new int[]{MotionEvent.ACTION_DOWN,MotionEvent.ACTION_MOVE,MotionEvent.ACTION_MOVE,MotionEvent.ACTION_MOVE,MotionEvent.ACTION_UP}) {
                    float pos=185-i*40;
                    MotionEvent e=MotionEvent.obtain(start,start+i*18,action,horizontal?pos:80,horizontal?80:pos,0);
                    view.dispatchTouchEvent(e);
                    e.recycle();
                    i++;
                }
                require(engine.drags==count,"one event per drag");
            }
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
}
