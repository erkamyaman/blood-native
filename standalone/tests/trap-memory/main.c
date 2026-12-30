#include "blood_app.h"
#include <assert.h>
#ifdef __ANDROID__
#include <malloc.h>
#else
#include <malloc/malloc.h>
#endif
#include <stdio.h>
#include <string.h>

static int64_t live_bytes(void) {
#ifdef __ANDROID__
    return mallinfo().uordblks;
#else
    malloc_statistics_t stats = {0};
    malloc_zone_statistics(NULL, &stats);
    return stats.size_in_use;
#endif
}

static int64_t trial(int preload, int large, int fail, uint32_t *closed) {
    uint32_t handle[2] = {0};
    uint8_t output[65536];
    uint32_t start[] = {0, 0, 0, 1, 0, 0x43c30000, 0x44480000, 0x40000000, 0x3f800000,
                        0, 0, 0, 0, 0, 0, 0, 17, 0};
    uint32_t reply[] = {0, 0, 0, 7, 1, 1, 200, 2, 0};
    memcpy(&reply[8], fail ? "no" : "ok", 2);
    int64_t baseline = live_bytes();
    assert(bn_open((uint8_t *)handle, sizeof(handle)) == 1);
    uint32_t started = bn_step(handle[0], handle[1], (uint8_t *)start, sizeof(start), output, sizeof(output));
    assert(started > 1);
    if (large) {
        static uint8_t big[2097152], again[2097152];
        memcpy(&reply[8], "lg", 2);
        uint32_t size = bn_step(handle[0], handle[1], (uint8_t *)reply, sizeof(reply), output, sizeof(output));
        assert(size > 1048576 && size <= sizeof(big));
        memset(big, 0xa5, sizeof(big));
        memset(again, 0x5a, sizeof(again));
        assert(bn_rest(handle[0], handle[1], output, sizeof(output)) == size);
        assert(bn_rest(handle[0], handle[1], big, sizeof(big)) == size);
        assert(bn_rest(handle[0], handle[1], again, sizeof(again)) == size);
        assert(memcmp(big, again, size & ~1u) == 0);
        int64_t before = live_bytes();
        // An empty batch supersedes the large reply without changing the screen.
        assert(bn_step(handle[0], handle[1], (uint8_t *)reply, 12, output, sizeof(output)) == 1);
        int64_t released = before - live_bytes();
        printf("released=%lld bytes\n", (long long)released);
        assert(released >= 1048576);
        memcpy(&reply[8], fail ? "no" : "ok", 2);
    }
    if (preload) {
        memcpy(&reply[8], "ok", 2);
        assert(bn_step(handle[0], handle[1], (uint8_t *)reply, sizeof(reply), output, sizeof(output)) > 1);
        assert(live_bytes() - baseline >= 1048576);
        memcpy(&reply[8], fail ? "no" : "ok", 2);
    }
    uint32_t result = bn_step(handle[0], handle[1], (uint8_t *)reply, sizeof(reply), output, sizeof(output));
    if (fail) {
        assert(result == 0);
        const char *reason = blood_last_trap_msg();
        assert(reason && strstr(reason, "bounds_check"));
    } else {
        assert(result > 1);
    }
    *closed = bn_close(handle[0], handle[1]);
    int64_t delta = live_bytes() - baseline;
    printf("%s close=%u retained=%lld bytes\n", fail ? "trap" : "control", *closed, (long long)delta);
    assert(fail || *closed == 1);
    return delta;
}

int main(int argc, char **argv) {
    int preload = argc == 2 && strcmp(argv[1], "preload") == 0;
    int large = argc == 2 && strcmp(argv[1], "large") == 0;
    if (large) {
        uint32_t closed;
        return trial(0, 1, 0, &closed) > 131072;
    }
    printf("payload allocated in %s callback\n", preload ? "previous" : "measured");
    uint32_t closed;
    for (int i = 0; i < 5; ++i) trial(preload, 0, 0, &closed);
    int64_t control = trial(preload, 0, 0, &closed);
    int64_t trapped = trial(preload, 0, 1, &closed);
    return closed != 1 || control > 131072 || trapped > 131072 || trapped - control > 131072;
}
