// search-indexing — begin
package com.margelo.nitro.nitrorouter

import android.content.Context
import androidx.appsearch.app.AppSearchSchema
import androidx.appsearch.app.AppSearchSession
import androidx.appsearch.app.GenericDocument
import androidx.appsearch.app.PutDocumentsRequest
import androidx.appsearch.app.RemoveByDocumentIdRequest
import androidx.appsearch.app.SearchSpec
import androidx.appsearch.app.SetSchemaRequest
import androidx.appsearch.localstorage.LocalStorage
import com.margelo.nitro.core.Promise
import com.margelo.nitro.renderer.AndroidHost
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/**
 * The app's search corpus, an AppSearch local-storage database. Entries expire through the
 * document's time to live, so an expired page is gone from every query. AppSearch is the app's own
 * index; a result reaches the app as a `dev.nitrorouter.SEARCH` intent carrying the install's
 * secret, which `NitroRouterActivity` forwards with the source `search`.
 */
internal object SearchCorpus {
  const val DATABASE = "nitro-router-search"
  const val SCHEMA = "NitroRouterEntry"
  const val NAMESPACE = "nitro-router"

  private val lock = Mutex()
  private var session: AppSearchSession? = null

  private val schema =
    AppSearchSchema.Builder(SCHEMA)
      .addProperty(
        AppSearchSchema.StringPropertyConfig.Builder("title")
          .setCardinality(AppSearchSchema.PropertyConfig.CARDINALITY_OPTIONAL)
          .setTokenizerType(AppSearchSchema.StringPropertyConfig.TOKENIZER_TYPE_PLAIN)
          .setIndexingType(AppSearchSchema.StringPropertyConfig.INDEXING_TYPE_PREFIXES)
          .build()
      )
      .addProperty(
        AppSearchSchema.StringPropertyConfig.Builder("description")
          .setCardinality(AppSearchSchema.PropertyConfig.CARDINALITY_OPTIONAL)
          .setTokenizerType(AppSearchSchema.StringPropertyConfig.TOKENIZER_TYPE_PLAIN)
          .setIndexingType(AppSearchSchema.StringPropertyConfig.INDEXING_TYPE_PREFIXES)
          .build()
      )
      .addProperty(
        AppSearchSchema.StringPropertyConfig.Builder("keywords")
          .setCardinality(AppSearchSchema.PropertyConfig.CARDINALITY_REPEATED)
          .setTokenizerType(AppSearchSchema.StringPropertyConfig.TOKENIZER_TYPE_PLAIN)
          .setIndexingType(AppSearchSchema.StringPropertyConfig.INDEXING_TYPE_PREFIXES)
          .build()
      )
      .addProperty(
        AppSearchSchema.StringPropertyConfig.Builder("thumbnail")
          .setCardinality(AppSearchSchema.PropertyConfig.CARDINALITY_OPTIONAL)
          .build()
      )
      .build()

  /** Runs `block` on the opened session; a failure of AppSearch surfaces as the call's error. */
  suspend fun <T> use(context: Context, block: suspend (AppSearchSession) -> T): T =
    withContext(Dispatchers.IO) {
      lock.withLock {
        val open =
          session
            ?: LocalStorage.createSearchSessionAsync(LocalStorage.SearchContext.Builder(context, DATABASE).build())
              .get()
              .also { opened ->
                opened.setSchemaAsync(SetSchemaRequest.Builder().addSchemas(schema).build()).get()
                session = opened
              }
        block(open)
      }
    }
}

class HybridSearchIndex : HybridSearchIndexSpec() {
  private val context: Context
    get() = AndroidHost.context

  override fun index(entries: Array<SearchEntry>): Promise<Unit> =
    Promise.async {
      SearchCorpus.use(context) { session ->
        val now = System.currentTimeMillis()
        val documents =
          entries.map { entry ->
            val builder =
              GenericDocument.Builder<GenericDocument.Builder<*>>(SearchCorpus.NAMESPACE, entry.href, SearchCorpus.SCHEMA)
                .setPropertyString("title", entry.title)
                .setPropertyString("keywords", *entry.keywords)
            entry.description?.let { builder.setPropertyString("description", it) }
            entry.thumbnail?.let { builder.setPropertyString("thumbnail", it) }
            // Time to live counts from the creation timestamp, so an entry that is already past
            // expiry is dropped by the first query.
            entry.expiresAt?.let { builder.setTtlMillis((it.toLong() - now).coerceAtLeast(1L)) }
            builder.build()
          }
        val result = session.putAsync(PutDocumentsRequest.Builder().addGenericDocuments(documents).build()).get()
        result.failures.values.firstOrNull()?.let { throw RuntimeException(it.errorMessage ?: "AppSearch refused an entry.") }
      }
    }

  override fun remove(hrefs: Array<String>): Promise<Unit> =
    Promise.async {
      SearchCorpus.use(context) { session ->
        session
          .removeAsync(RemoveByDocumentIdRequest.Builder(SearchCorpus.NAMESPACE).addIds(hrefs.toList()).build())
          .get()
        Unit
      }
    }

  override fun removeAll(): Promise<Unit> =
    Promise.async {
      SearchCorpus.use(context) { session ->
        session
          .removeAsync(
            "",
            SearchSpec.Builder().addFilterNamespaces(SearchCorpus.NAMESPACE).build(),
          )
          .get()
        Unit
      }
    }

  override fun openResult(href: String) {
    val intent =
      context.packageManager.getLaunchIntentForPackage(context.packageName)
        ?: throw RuntimeException("The app has no launch activity.")
    intent
      .setAction(NitroRouterActivity.SEARCH_ACTION)
      .putExtra(NitroRouterActivity.HREF_EXTRA, href)
      .putExtra(NitroRouterActivity.TOKEN_EXTRA, InstallToken.value(context))
      .addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
    context.startActivity(intent)
  }

  override fun query(text: String, limit: Double): Promise<Array<SearchEntry>> =
    Promise.async {
      SearchCorpus.use(context) { session ->
        val spec =
          SearchSpec.Builder()
            .addFilterNamespaces(SearchCorpus.NAMESPACE)
            .setTermMatch(SearchSpec.TERM_MATCH_PREFIX)
            .setResultCountPerPage(limit.toInt().coerceIn(1, 100))
            .build()
        val page = session.search(text, spec).nextPageAsync.get()
        page
          .take(limit.toInt())
          .map { result ->
            val document = result.genericDocument
            SearchEntry(
              href = document.id,
              title = document.getPropertyString("title") ?: "",
              description = document.getPropertyString("description"),
              keywords = document.getPropertyStringArray("keywords") ?: emptyArray(),
              thumbnail = document.getPropertyString("thumbnail"),
              expiresAt =
                if (document.ttlMillis > 0) (document.creationTimestampMillis + document.ttlMillis).toDouble() else null,
            )
          }
          .toTypedArray()
      }
    }

  companion object : HybridSearchIndexSpec.Companion {
    override fun constructor() = HybridSearchIndex()
  }
}
// search-indexing — end
