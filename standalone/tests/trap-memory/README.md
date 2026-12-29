# Check trap cleanup on macOS and Android

Run `./run.sh` on macOS with the Plasma version of Blood on your path. The script builds a temporary release library against the real host. It never calls into the app after a failed close.

For an arm64 Android emulator, set `ANDROID_NDK_HOME`, put `adb` on your path and run `./run.sh emulator-5580` with your emulator serial. The test runs as a separate process using the Android release library and measures allocated bytes with `mallinfo`. It removes its temporary files on exit.

Add `--preload` before the optional serial to fill the vector during an earlier successful callback. The probe verifies that the allocation is live before the measured callback. Run each case in a fresh process. On Blood 0.0.25, both cases retained the vector after the trap, including when the failing callback did not grow it.

The test warms the allocator with five ordinary engine lifetimes. It then compares a successful callback with a callback that fills the same 1 MiB state vector and reads one element beyond its end. The host receives a bounds trap and attempts to close the engine. Each line shows whether close succeeded and the change in live malloc bytes.

This is an opt-in diagnostic for [Blood issue 950](https://github.com/anomalyco/blood/issues/950). It currently exits 1 on Blood 0.0.25 and 0.0.26. It requires a successful close and checks that retained growth stays under a 128 KiB noise allowance. Passing this probe alone cannot establish cleanup for every kind of trap.

The Android engine tests and iOS trap tests cover a separate case. If one engine fails, idle engines in the same process close on the next main loop turn, even if they never receive another event. The registry holds weak references. A failed engine still needs a new process before it can run again. The tests above measure the allocation left by the failing callback itself.

## Oversized replies

Run `./run.sh --large` or `./run.sh --large emulator-5580` to test output storage independently of the trap. The app sends a 1 MiB text node. The probe checks short reads, two identical full retries, and at least 1 MiB reclaimed when a new step supersedes the reply. Plasma keeps buffers of up to 1 MiB for reuse. Larger replies may require a new allocation each frame. This check returns success on normal cleanup. It does not test recovery from a failed callback.
