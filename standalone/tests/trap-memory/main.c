#include "blood_app.h"
#include <assert.h>
#include <malloc/malloc.h>
#include <stdio.h>
#include <string.h>

static int64_t live_bytes(void) {
    malloc_statistics_t stats = {0};
    malloc_zone_statistics(NULL, &stats);
    return stats.size_in_use;
}

static int64_t trial(int fail, uint32_t *closed) {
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

int main(void) {
    uint32_t closed;
    for (int i = 0; i < 5; ++i) trial(0, &closed);
    int64_t control = trial(0, &closed);
    int64_t trapped = trial(1, &closed);
    return closed != 1 || control > 131072 || trapped > 131072 || trapped - control > 131072;
}
