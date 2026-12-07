package com.margelo.nitro.flyck_ui

import android.view.View
import com.margelo.nitro.renderer.NitroViewGroup

/**
 * Finishes a layout request that no ancestor will act on.
 *
 * Nitro UI asks a custom group like this one for layout whenever one of its children gets a new
 * frame. When the row is still being built off-screen, the renderer then lays each ancestor out
 * from its own frame without measuring its children, which clears their pending flags but never
 * reaches this group. The request is left stranded: nothing draws it, and Android's launch layer,
 * which waits for every pending layout, stays up for good.
 *
 * Call from `requestLayout()`. After the current batch of frames, a group still waiting while its
 * parent is not lays itself out at its current size.
 */
internal class StrandedLayout(private val group: NitroViewGroup) {
  private var scheduled = false

  fun requested() {
    if (scheduled) return
    scheduled = true
    group.post {
      scheduled = false
      settle()
    }
  }

  internal fun settle() {
    val parent = group.parent as? View ?: return
    if (!group.isAttachedToWindow || !group.isLayoutRequested || parent.isLayoutRequested) return
    group.measure(
      View.MeasureSpec.makeMeasureSpec(group.width, View.MeasureSpec.EXACTLY),
      View.MeasureSpec.makeMeasureSpec(group.height, View.MeasureSpec.EXACTLY),
    )
    group.layout(group.left, group.top, group.right, group.bottom)
  }
}
