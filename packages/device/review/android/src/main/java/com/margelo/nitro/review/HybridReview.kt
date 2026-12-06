package com.margelo.nitro.review

import com.google.android.play.core.ktx.launchReview
import com.google.android.play.core.ktx.requestReview
import com.google.android.play.core.review.ReviewManagerFactory
import com.margelo.nitro.core.Promise
import com.margelo.nitro.renderer.AndroidHost
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Play In-App Review. Play decides whether the prompt shows, and does not say; when Play is not
 * available, such as on an emulator image without it, the request resolves without a prompt.
 */
class HybridReview : HybridReviewSpec() {
  override fun request(): Promise<Unit> =
    Promise.async {
      withContext(Dispatchers.Main) {
        val manager = ReviewManagerFactory.create(AndroidHost.context)
        // A failed flow is not an error for the app: the user simply is not asked.
        runCatching {
          val info = manager.requestReview()
          manager.launchReview(AndroidHost.activity, info)
        }
        Unit
      }
    }

  companion object : HybridReviewSpec.Companion {
    override fun constructor() = HybridReview()
  }
}
