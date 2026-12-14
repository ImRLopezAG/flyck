package com.margelo.nitro.flyck_ui

import android.content.ClipData
import android.content.ClipDescription
import android.content.Context
import android.view.DragEvent
import android.view.GestureDetector
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.widget.EditText
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

class HybridControlInputRegion
private constructor(override val nativeState: ViewState, private val group: InputRegionGroup) :
  HybridControlInputRegionSpec(), NativeView, ViewOperations by nativeState {
  override var dragText: String? = null
    set(value) {
      if (field != null && value == null) group.cancelGesture()
      field = value
    }
  override var shortcuts: Array<ControlInputShortcut> = emptyArray()
    set(value) {
      field = value
      group.isFocusableInTouchMode = value.isNotEmpty()
      group.isFocusable = value.isNotEmpty()
    }
  override var onShortcut: Callback<(Double) -> Unit>? = null
  override var onDropText: Callback<(String) -> Unit>? = null
  override var onHoverChange: Callback<(Boolean) -> Unit>? = null
    set(value) {
      field = value
      if (value == null) group.hovering = false
    }

  init {
    nativeState.bind(this)
    group.owner = this
  }

  companion object : HybridControlInputRegionSpec.Companion {
    override fun constructor(): HybridControlInputRegion {
      val group = InputRegionGroup(AndroidHost.context)
      return HybridControlInputRegion(ViewState(group), group)
    }
  }
}

private class InputRegionGroup(context: Context) : NitroViewGroup(context) {
  lateinit var owner: HybridControlInputRegion
  var hovering = false

  override fun dispatchHoverEvent(event: MotionEvent): Boolean {
    val callback = owner.onHoverChange
    if (callback != null && event.getToolType(0) != MotionEvent.TOOL_TYPE_FINGER) {
      val inside = event.actionMasked != MotionEvent.ACTION_HOVER_EXIT
      if (hovering != inside) {
        hovering = inside
        callback.callSync(inside)
      }
      return super.dispatchHoverEvent(event) || inside
    }
    return super.dispatchHoverEvent(event)
  }

  override fun onDragEvent(event: DragEvent): Boolean {
    val callback = owner.onDropText ?: return super.onDragEvent(event)
    return when (event.action) {
      DragEvent.ACTION_DRAG_STARTED ->
        event.clipDescription?.hasMimeType(ClipDescription.MIMETYPE_TEXT_PLAIN) == true
      DragEvent.ACTION_DROP -> {
        val clip = event.clipData ?: return false
        val text = (0 until clip.itemCount).firstNotNullOfOrNull { clip.getItemAt(it).text } ?: return false
        callback.callSync(text.toString())
        true
      }
      else -> true
    }
  }

  override fun dispatchKeyEvent(event: KeyEvent): Boolean {
    if (super.dispatchKeyEvent(event)) return true
    if (event.action != KeyEvent.ACTION_DOWN || event.repeatCount != 0 ||
      event.isMetaPressed || findFocus() is EditText) return false
    val key = event.getUnicodeChar(0).toChar().lowercaseChar().toString()
    val index = owner.shortcuts.indexOfFirst {
      it.key == key && it.primary == event.isCtrlPressed &&
        it.alt == event.isAltPressed && it.shift == event.isShiftPressed
    }
    if (index < 0) return false
    val callback = owner.onShortcut ?: return false
    callback.callSync(index.toDouble())
    return true
  }

  private val detector = GestureDetector(context, object : GestureDetector.SimpleOnGestureListener() {
    override fun onDown(event: MotionEvent) = true

    override fun onSingleTapUp(event: MotionEvent): Boolean {
      if (owner.shortcuts.isNotEmpty() && focusedChild == null) requestFocus()
      return false
    }

    override fun onLongPress(event: MotionEvent) {
      val text = owner.dragText ?: return
      if (!isAttachedToWindow || width == 0 || height == 0) return
      startDragAndDrop(ClipData.newPlainText(null, text), View.DragShadowBuilder(this@InputRegionGroup),
        null, View.DRAG_FLAG_GLOBAL)
    }
  })

  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    // Observe the stream without intercepting taps, scrolling or focus from children.
    val enabled = owner.dragText != null || owner.shortcuts.isNotEmpty()
    if (enabled) detector.onTouchEvent(event)
    return super.dispatchTouchEvent(event) || enabled
  }

  override fun onDetachedFromWindow() {
    hovering = false
    cancelGesture()
    super.onDetachedFromWindow()
  }

  fun cancelGesture() {
    val cancel = MotionEvent.obtain(0, 0, MotionEvent.ACTION_CANCEL, 0f, 0f, 0)
    detector.onTouchEvent(cancel)
    cancel.recycle()
  }
}
