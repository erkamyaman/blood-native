# Check trap cleanup on macOS

Run `./run.sh` on macOS with the Plasma version of Blood on your path. The script builds a temporary release library against the real host. It never calls into the app after a failed close.

The test warms the allocator with five ordinary engine lifetimes. It then compares a successful callback with a callback that fills the same 1 MiB state vector and reads one element beyond its end. The host receives a bounds trap and attempts to close the engine. Each line shows whether close succeeded and the change in live malloc bytes.

This is an opt-in diagnostic for [Blood issue 950](https://github.com/anomalyco/blood/issues/950). It currently exits 1 on Blood 0.0.25 and 0.0.26. It requires a successful close and checks that retained growth stays under a 128 KiB noise allowance. Passing this probe alone cannot establish cleanup for every kind of trap.
