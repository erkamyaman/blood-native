package dev.bloodnative.tour;

import android.app.Activity;
import android.app.Instrumentation;
import android.os.Bundle;
import android.view.View;

public final class EngineTests extends Instrumentation {
    static { System.loadLibrary("bloodnative"); }
    private static native void reset(int failure);
    private static native int stepCount();
    private static native int restCount();
    private static native int closeCount();

    private int lastFailure;

    @Override public void onCreate(Bundle args) {
        super.onCreate(args);
        lastFailure = Integer.parseInt(args.getString("closeFailure"));
        start();
    }

    @Override public void onStart() {
        Bundle result = new Bundle();
        runOnMainSync(() -> {
            try {
                for (int scenario = 5; scenario <= 21; scenario++) {
                    result.putInt("case", scenario);
                    check(scenario);
                }
                result.putInt("case", lastFailure);
                int[] stops = {0};
                Engine sibling = new Engine(() -> stops[0]++);
                check(lastFailure);
                require(Engine.requiresRelaunch(), "Expected a fresh process");
                int steps = stepCount(), closes = closeCount();
                View view = new View(getTargetContext());
                view.layout(0, 0, 390, 800);
                sibling.update(view);
                sibling.close();
                released(sibling);
                require(stops[0] == 1 && stepCount() == steps && closeCount() == closes + 1,
                        "Existing engine stepped after another engine trapped");
                closes = closeCount();
                for (int attempt = 0; attempt < 30; attempt++) {
                    int[] refused = {0};
                    Engine next = new Engine(() -> refused[0]++);
                    next.close();
                    require(refused[0] == 1 && stepCount() == steps && closeCount() == closes,
                            "Reopened after a trap");
                }
            } catch (Throwable error) { result.putString("error",android.util.Log.getStackTraceString(error)); }
        });
        finish(result.containsKey("error") ? Activity.RESULT_CANCELED : Activity.RESULT_OK, result);
    }

    private static void require(boolean condition, String reason) {
        if (!condition) throw new AssertionError(reason);
    }

    private void released(Engine engine) {
        for (String name : new String[]{"input", "output"}) {
            try {
                java.lang.reflect.Field field = Engine.class.getDeclaredField(name);
                field.setAccessible(true);
                require(field.get(engine) == null, "Stopped runtime retained " + name);
            } catch (ReflectiveOperationException error) {
                throw new AssertionError(error);
            }
        }
    }

    private void check(int failure) {
        reset(failure);
        int[] failures = {0};
        Engine engine = new Engine(() -> {
            require(closeCount() == (failure == 1 ? 0 : 1), "Not closed before callback");
            require(Engine.requiresRelaunch() == (failure <= 3 || failure == 22 || failure == 23), "Wrong restart policy");
            failures[0]++;
        });
        int[] commits = {0}, cancellations = {0};
        engine.onCall = (token, module, method, args) -> {};
        engine.onCancel = token -> {
            require(token == 7, "Wrong token");
            cancellations[0]++;
        };
        engine.onChange = () -> commits[0]++;
        View root = new View(getTargetContext());
        root.layout(0,0,400,800);
        engine.update(root);
        if (failure == 1) {
            require(!engine.active(0) && stepCount() == 0, "Used a failed handle");
            released(engine);
            engine.close();
            require(failures[0] == 1, "Missing startup failure");
            require(closeCount() == 0, "Closed an invalid handle");
            return;
        }
        require(engine.active(7) && commits[0] == 1, "Expected live engine");
        if (failure == 15) {
            require(engine.back() && !engine.back() && engine.active(7), "Failed to read resized output");
        } else if (failure == 4) engine.close();
        else {
            Engine.Node before = engine.roots.get(0);
            engine.back();
            require(!engine.active(0) && !engine.active(7), "Trap kept tasks alive");
            require(engine.roots.size() == 1 && engine.roots.get(0) == before, "Lost the last screen");
            root.layout(0,0,800,400);
            engine.update(root);
            engine.reply(7, true, 200, "late");
            require(!engine.back() && stepCount() == 2 && commits[0] == 1, "Reentered after trap");
        }
        if (failure != 15) released(engine);
        engine.close();
        released(engine);
        engine.close();
        require(failures[0] == (failure == 4 || failure == 15 ? 0 : 1), "Unexpected failure callbacks");
        require(restCount() == (failure == 3 || failure == 14 || failure == 15 ? 1 : 0), "Unexpected output retry");
        require(closeCount() == 1 && cancellations[0] == 1, "Expected single teardown");
    }
}
