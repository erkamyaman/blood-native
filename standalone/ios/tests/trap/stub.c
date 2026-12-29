#include "blood_app.h"
#include <assert.h>
#include <string.h>

int mode, steps, closes;
static uint32_t required;

static uint32_t write_words(uint8_t *out, size_t length, const uint32_t *words, size_t size) {
    assert(length >= size);
    memcpy(out, words, size);
    return (uint32_t)size | 1;
}

#define OUTPUT(...) write_words(out, length, (uint32_t[]){__VA_ARGS__}, sizeof((uint32_t[]){__VA_ARGS__}))

const char *blood_last_trap_msg(void) { return "test trap"; }

uint32_t bn_open(uint8_t *out, size_t length) {
    if (mode == 1) return 0;
    assert(length >= 8);
    out[0] = 42;
    return 1;
}

uint32_t bn_step(uint32_t lo, uint32_t hi, const uint8_t *input, size_t input_length, uint8_t *out, size_t length) {
    assert(lo == 42 && hi == 0);
    steps++;
    if (steps == 1) {
        return OUTPUT(
            1, 1, 4, 0x77656956,
            2, 12, 1, 0, 0,
            6, 12,
            12, 10, 2, 0,
            14, 7, 0, 0, 2, 0x5d5b
        );
    }
    switch (mode) {
        case 2: case 18: return 0;
        case 4: case 19: return OUTPUT(6);
        case 5: return OUTPUT(1, 2, UINT32_MAX);
        case 6: return OUTPUT(4, 12, UINT32_MAX);
        case 7: return 3;
        case 8: return UINT32_MAX - 2;
        case 11: return OUTPUT(6, 404);
        case 12: return OUTPUT(255);
        case 13: return OUTPUT(3, 12, 1, (99 << 16) | 1);
        case 14: return OUTPUT(14, 8, 0);
        case 15: return OUTPUT(2, 13, 404);
        case 16: return OUTPUT(3, 12, 1, (13 << 16) | 1, UINT32_MAX);
    }
    required = (uint32_t)length + 8;
    return required | 1;
}

uint32_t bn_rest(uint32_t lo, uint32_t hi, uint8_t *out, size_t length) {
    assert(length >= required);
    if (mode == 17) {
        uint32_t *words = (uint32_t *)out;
        for (size_t i = 0; i < required / 4; i += 2) {
            words[i] = i + 2 == required / 4 ? 6 : 17;
            words[i + 1] = 12;
        }
        return required | 1;
    }
    if (mode == 9) return (uint32_t)length + 5;
    if (mode == 10) return 1;
    assert(mode == 3);
    return 0;
}

uint32_t bn_close(uint32_t lo, uint32_t hi) {
    assert(lo == 42 && hi == 0);
    closes++;
    return mode == 18 || mode == 19 || mode == 20 ? 0 : 1;
}
