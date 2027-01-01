package eu.nordicwatch.beta;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.widget.ImageView;
import android.widget.Toast;
import androidx.browser.customtabs.*;
import androidx.browser.trusted.TrustedWebActivityIntentBuilder;
import java.util.Arrays;

public final class LaunchActivity extends Activity {
    private static final Uri HOME = Uri.parse("https://nordicwatch-staging-51.rospiggen.workers.dev/");
    private final Handler timer = new Handler(Looper.getMainLooper());
    private boolean bound, launched;
    private final CustomTabsServiceConnection connection = new CustomTabsServiceConnection() {
        @Override public void onCustomTabsServiceConnected(ComponentName name, CustomTabsClient client) {
            if (launched || isFinishing() || isDestroyed()) return;
            try {
                CustomTabsSession session = client.newSession(null);
                if (session != null) {
                    new TrustedWebActivityIntentBuilder(HOME).build(session).launchTrustedWebActivity(LaunchActivity.this);
                    launched = true;
                    finish();
                    return;
                }
            } catch (RuntimeException unavailable) {
                // Older providers can decline the session.
            }
            fallback();
        }
        @Override public void onServiceDisconnected(ComponentName name) { fallback(); }
    };

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        ImageView mark = new ImageView(this);
        mark.setImageResource(getApplicationInfo().icon);
        mark.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        mark.setContentDescription("NordicWatch Beta");
        setContentView(mark);
        try {
            String browser = CustomTabsClient.getPackageName(this,
                Arrays.asList("com.android.chrome","com.chrome.beta","com.microsoft.emmx"));
            if (browser != null) bound = CustomTabsClient.bindCustomTabsService(this,browser,connection);
        } catch (RuntimeException unavailable) { bound = false; }
        if (bound) timer.postDelayed(this::fallback,4000);
        else fallback();
    }

    private void fallback() {
        if (launched || isFinishing() || isDestroyed()) return;
        launched = true;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW,HOME).addCategory(Intent.CATEGORY_BROWSABLE));
        } catch (RuntimeException missing) {
            Toast.makeText(this,"NordicWatch Beta requires a web browser",Toast.LENGTH_LONG).show();
        }
        finish();
    }

    @Override protected void onDestroy() {
        timer.removeCallbacksAndMessages(null);
        if (bound) unbindService(connection);
        super.onDestroy();
    }
}
