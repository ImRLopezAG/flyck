package com.margelo.nitro.flyck_updates

import kotlin.io.path.createTempDirectory

fun main() {
  val root = createTempDirectory().toFile()
  fun open(schema: String = "v1") = UpdatesStore(root, "1", schema)
  fun stage(store: UpdatesStore, id: String) {
    val bytes = id.toByteArray()
    store.stage("v1", id, bytes, UpdatesStore.sha256Base64Url(bytes), "")
  }
  try {
    val first = open()
    stage(first, "current")
    check(first.chooseLaunch().updateId == "current")
    first.markHealthy()
    stage(first, "bad")
    check(first.chooseLaunch().updateId == "bad")
    check(first.chooseLaunch().updateId == "bad")
    val second = open()
    check(second.chooseLaunch().updateId == "current")
    stage(second, "waiting")
    val third = open()
    check(third.chooseLaunch().path == null && third.snapshot().safeMode)
    val fourth = open()
    check(fourth.chooseLaunch().path == null && fourth.snapshot().pending == "waiting")
    fourth.markHealthy()
    check(fourth.chooseLaunch().updateId == "waiting")
    fourth.markHealthy()
    val other = open("v2")
    check(runCatching { stage(other, "wrong") }.isFailure)
    check(other.chooseLaunch().path == null && other.snapshot().current == null)
  } finally {
    root.deleteRecursively()
  }
}
