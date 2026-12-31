package app.zilmivo.screen;

import android.content.Context;
import android.graphics.*;
import android.view.View;

/** Draw one annotated frame in the Screen activity, never over other apps. */
final class FocusPreview extends View {
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
    private final RectF frame = new RectF();
    private SharedFocus.Mark shown;
    private Bitmap bitmap;

    FocusPreview(Context context) {
        super(context);
        setVisibility(GONE);
    }

    void show(SharedFocus.Mark next) {
        if (shown == next) return;
        shown = next;
        bitmap = next == null ? null : BitmapFactory.decodeByteArray(next.image, 0, next.image.length);
        setVisibility(bitmap == null ? GONE : VISIBLE);
        if (next != null) setContentDescription("Shared preview at " + next.zoom + " times zoom. Point at "
            + next.x / 10 + " percent from left, " + next.y / 10 + " percent from top.");
        invalidate();
    }

    @Override protected void onDraw(Canvas canvas) {
        if (bitmap == null || shown == null) return;
        canvas.drawColor(0xff070f1d);
        float w = getWidth(), h = getHeight();
        float scale = Math.min(w / bitmap.getWidth(), h / bitmap.getHeight());
        float fw = bitmap.getWidth() * scale, fh = bitmap.getHeight() * scale;
        float left = (w - fw) / 2, top = (h - fh) / 2;
        float x = shown.x / 1000f, y = shown.y / 1000f, z = shown.zoom;
        float dx = left + fw * Math.max(1-z, Math.min(0, .5f - x*z));
        float dy = top + fh * Math.max(1-z, Math.min(0, .5f - y*z));
        canvas.save();
        canvas.clipRect(left, top, left + fw, top + fh);
        frame.set(dx, dy, dx + fw*z, dy + fh*z);
        canvas.drawBitmap(bitmap, null, frame, paint);
        canvas.restore();
        float cx = dx + x*fw*z, cy = dy + y*fh*z;
        float dp = getResources().getDisplayMetrics().density;
        paint.setColor(0x66257cff);
        canvas.drawCircle(cx,cy,15*dp,paint);
        paint.setColor(Color.WHITE);
        canvas.drawCircle(cx,cy,9*dp,paint);
        paint.setColor(0xff165df5);
        canvas.drawCircle(cx,cy,6*dp,paint);
    }
}
