package app.moodpixels.widget;

import static org.junit.Assert.*;

import android.appwidget.*;
import android.content.*;
import android.os.Bundle;
import android.view.*;
import android.widget.*;
import java.time.ZonedDateTime;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowAppWidgetManager;

@RunWith(RobolectricTestRunner.class)
@Config(
    sdk = {26, 35},
    qualifiers = "en-rGB-w390dp-h844dp-xhdpi")
public class WidgetTest {
  @Test
  public void setup() {
    SetupActivity a = Robolectric.buildActivity(SetupActivity.class).setup().get();
    assertEquals("app.moodpixels.widget", a.getPackageName());
    ViewGroup root = a.findViewById(android.R.id.content);
    assertTrue(root.getChildCount() > 0);
  }

  @Test
  public void widget() {
    Context ctx = RuntimeEnvironment.getApplication();
    AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
    ShadowAppWidgetManager shadow = Shadows.shadowOf(mgr);
    int id = shadow.createWidget(MoodWidget.class, R.layout.widget_wide);
    for (int w : new int[] {310, 144}) {
      Bundle b = new Bundle();
      b.putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, w);
      mgr.updateAppWidgetOptions(id, b);
      MoodWidget.Companion.draw(ctx, null);
      View v = shadow.getViewFor(id);
      assertNotNull(v);
      assertEquals(
          "Tap to connect", ((TextView) v.findViewById(R.id.headline)).getText().toString());
      for (int face : new int[] {R.id.sparkly, R.id.cozy, R.id.sad, R.id.frustrated, R.id.tired}) {
        ImageView img = v.findViewById(face);
        assertNotNull(img.getDrawable());
        assertTrue(img.hasOnClickListeners());
      }
    }
    ctx.getSharedPreferences("widget", 0)
        .edit()
        .putString("token", "fixture")
        .putLong("until", System.currentTimeMillis() + 10000)
        .commit();
    MoodWidget.Companion.draw(ctx, null);
    assertEquals(
        "Save Cozy", shadow.getViewFor(id).findViewById(R.id.cozy).getContentDescription());
  }

  @Test
  public void selectionFollowsConfirmedChanges() {
    CheckIn tap = new CheckIn(Face.Sad, "2026-12-17", 0);
    assertEquals(Face.Sad, tap.selectionAfter(null, Result.SAVED));
    assertEquals(Face.Sad, tap.selectionAfter(Face.Cozy, Result.SAVED));
    assertEquals(Face.Sad, tap.selectionAfter(Face.Sad, Result.SAVED));
    assertEquals(Face.Cozy, tap.selectionAfter(Face.Cozy, Result.RETRY));
    assertEquals(Face.Cozy, tap.selectionAfter(Face.Cozy, Result.EXISTS));
    assertNull(tap.selectionAfter(Face.Cozy, Result.RECONNECT));
  }

  @Test
  public void payload() {
    for (Face f : Face.values()) {
      CheckIn c = CheckIn.Companion.now(f, ZonedDateTime.parse("2026-12-18T00:02:00+03:30"));
      assertEquals(-210, c.getOffset());
      assertEquals("2026-12-18", c.getDay());
      assertEquals(
          "{\"mood\":\"" + f + "\",\"entryDate\":\"2026-12-18\",\"offset\":-210}", c.json());
      assertEquals(Result.SAVED, c.result(201, true, false));
      assertEquals(Result.EXISTS, c.result(409, false, true));
      assertEquals(Result.RETRY, c.result(201, false, false));
      assertEquals(Result.RECONNECT, c.result(401, false, false));
      assertEquals(Result.DATE, c.result(422, false, false));
    }
  }
}
