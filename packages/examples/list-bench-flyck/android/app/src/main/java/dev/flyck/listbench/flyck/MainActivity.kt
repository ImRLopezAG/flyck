package dev.flyck.listbench.flyck

import android.os.Bundle
import com.margelo.nitro.flyck.FlyckActivity

class MainActivity : FlyckActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    BenchNativeProbe(this).start()
  }
}
