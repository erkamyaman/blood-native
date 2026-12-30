package dev.bloodnative.tour;

import android.content.Context;
import android.net.Uri;
import android.view.Surface;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.exoplayer.ExoPlayer;

final class Media3Playback implements Renderer.Playback {
    private ExoPlayer player;

    public void prepare(Context context, Uri uri, Surface surface, Runnable ready, Runnable failed, Runnable ended) {
        player = new ExoPlayer.Builder(context).build();
        player.addListener(new Player.Listener() {
            @Override public void onRenderedFirstFrame() { ready.run(); }
            @Override public void onPlaybackStateChanged(int state) {
                if (state == Player.STATE_ENDED) ended.run();
            }
            @Override public void onPlayerError(PlaybackException error) {
                android.util.Log.w("BloodTour","ExoPlayer failed: " + error.getErrorCodeName(),error);
                failed.run();
            }
        });
        player.setVideoSurface(surface);
        player.setMediaItem(MediaItem.fromUri(uri));
        player.prepare();
    }

    public void loop(boolean enabled) {
        player.setRepeatMode(enabled ? Player.REPEAT_MODE_ONE : Player.REPEAT_MODE_OFF);
    }

    public void play(boolean enabled) {
        if (enabled && player.getPlaybackState() == Player.STATE_ENDED) player.seekToDefaultPosition();
        player.setPlayWhenReady(enabled);
    }

    public void release() {
        if (player != null) player.release();
        player = null;
    }
}
