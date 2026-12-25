package androidx.browser.customtabs;

import android.app.PendingIntent;
import android.os.Bundle;
import android.os.IBinder;

/**
 * Small bridge that adds the Custom Tabs session binder to a Trusted Web Activity launch intent.
 * Lives in the AndroidX package only to reach the package-private session binder accessor.
 */
public final class VoxSessionExtras {
    private VoxSessionExtras() { }

    public static void addSession(Bundle extras, CustomTabsSession session) {
        if (extras == null || session == null) {
            throw new IllegalArgumentException("session and extras are required");
        }
        IBinder binder = session.getBinder();
        if (binder == null) {
            throw new IllegalStateException("Custom Tabs session is not available");
        }
        extras.putBinder("android.support.customtabs.extra.SESSION", binder);
        PendingIntent id = session.getId();
        if (id != null) {
            extras.putParcelable("android.support.customtabs.extra.SESSION_ID", id);
        }
    }
}
