internal import CoreLocation
internal import Foundation
internal import MapKit
internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// Calls a JavaScript callback from a map event, reporting what it throws.
private func report(_ call: () throws -> Void) {
  do { try call() } catch { UIErrorHandler.report(error) }
}

private func coordinateRegion(_ region: NativeRegion) -> MKCoordinateRegion {
  MKCoordinateRegion(
    center: CLLocationCoordinate2D(latitude: region.latitude, longitude: region.longitude),
    span: MKCoordinateSpan(latitudeDelta: region.latitudeDelta, longitudeDelta: region.longitudeDelta))
}

private func nativeRegion(_ region: MKCoordinateRegion) -> NativeRegion {
  NativeRegion(
    latitude: region.center.latitude, longitude: region.center.longitude,
    latitudeDelta: region.span.latitudeDelta, longitudeDelta: region.span.longitudeDelta)
}

/// A marker with the id JavaScript gave it.
private final class Pin: MKPointAnnotation {
  var id = ""
}

/// The map's delegate, kept apart so the hybrid object needs no `NSObject` base.
private final class MapDelegate: NSObject, MKMapViewDelegate {
  var onRegion: ((MKCoordinateRegion) -> Void)?
  var onSelect: ((String) -> Void)?
  var onLoaded: (() -> Void)?
  var onFailure: ((String) -> Void)?
  var onUserLocationFailure: ((Error) -> Void)?

  func mapView(_ mapView: MKMapView, regionDidChangeAnimated animated: Bool) {
    onRegion?(mapView.region)
  }

  func mapView(_ mapView: MKMapView, didSelect view: MKAnnotationView) {
    guard let pin = view.annotation as? Pin else { return }
    onSelect?(pin.id)
    // Selecting again should report again.
    mapView.deselectAnnotation(pin, animated: false)
  }

  func mapViewDidFinishLoadingMap(_ mapView: MKMapView) {
    onLoaded?()
  }

  func mapViewDidFailLoadingMap(_ mapView: MKMapView, withError error: Error) {
    onFailure?(error.localizedDescription)
  }

  func mapView(_ mapView: MKMapView, didFailToLocateUserWithError error: Error) {
    onUserLocationFailure?(error)
  }
}

/// MapKit's map. It needs no API key. It never asks for location access: `showsUserLocation`
/// without it reports `permission` and leaves the user's position off.
final class HybridFlyckMapView: HybridFlyckMapViewSpec {
  typealias AllowedChildrenType = Never

  let layoutNode = LayoutNode()
  let view = MKMapView()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  private let delegate = MapDelegate()
  private let tap = UITapGestureRecognizer()
  private var tapTarget: TapTarget?
  private var readyReported = false
  private var regionApplied: NativeRegion?
  private var markersChanged = true
  private var permissionReported = false

  var region = NativeRegion(latitude: 0, longitude: 0, latitudeDelta: 90, longitudeDelta: 90)
  var markers: [NativeMarker] = [] { didSet { markersChanged = true } }
  var mapType: MapType = .standard
  var showsUserLocation = false
  var scrollEnabled = true
  var zoomEnabled = true
  var rotateEnabled = true
  var onReady: (any Callback<(), Void>)?
  var onError: (any Callback<(String, String), Void>)?
  var onRegionChange: (any Callback<(NativeRegion), Void>)?
  var onPress: (any Callback<(Double, Double), Void>)?
  var onMarkerPress: (any Callback<(String), Void>)?

  /// Taps reach the target through Objective-C, which the hybrid object is not.
  private final class TapTarget: NSObject {
    let handle: (UITapGestureRecognizer) -> Void
    init(_ handle: @escaping (UITapGestureRecognizer) -> Void) { self.handle = handle }
    @objc func tapped(_ recognizer: UITapGestureRecognizer) { handle(recognizer) }
  }

  override init() throws {
    try super.init()
    view.delegate = delegate
    delegate.onRegion = { [weak self] region in
      guard let self else { return }
      report { try self.onRegionChange?.callSync((nativeRegion(region))) }
    }
    delegate.onSelect = { [weak self] id in
      guard let self else { return }
      report { try self.onMarkerPress?.callSync((id)) }
    }
    delegate.onLoaded = { [weak self] in
      guard let self, !self.readyReported else { return }
      self.readyReported = true
      report { try self.onReady?.callSync(()) }
    }
    delegate.onFailure = { [weak self] message in self?.fail("map", message) }
    delegate.onUserLocationFailure = { [weak self] error in
      guard let self else { return }
      if (error as? CLError)?.code == .denied { self.reportPermission() }
    }
    let target = TapTarget { [weak self] recognizer in
      guard let self, recognizer.state == .ended else { return }
      let point = recognizer.location(in: self.view)
      // A tap on a marker selects it instead.
      if self.view.hitTest(point, with: nil) is MKAnnotationView { return }
      let coordinate = self.view.convert(point, toCoordinateFrom: self.view)
      report { try self.onPress?.callSync((coordinate.latitude, coordinate.longitude)) }
    }
    tapTarget = target
    tap.addTarget(target, action: #selector(TapTarget.tapped(_:)))
    tap.cancelsTouchesInView = false
    view.addGestureRecognizer(tap)
  }

  deinit {
    view.delegate = nil
    view.showsUserLocation = false
    view.removeAnnotations(view.annotations)
  }

  private func fail(_ code: String, _ message: String) {
    report { try onError?.callSync((code, message)) }
  }

  private func reportPermission() {
    guard !permissionReported else { return }
    permissionReported = true
    view.showsUserLocation = false
    fail("permission", "Location access isn't granted, so the map can't show the user. Ask with permissions.request(\"location\").")
  }

  func afterUpdate() throws {
    switch mapType {
    case .standard: view.mapType = .standard
    case .satellite: view.mapType = .satellite
    case .hybrid: view.mapType = .hybrid
    }
    view.isScrollEnabled = scrollEnabled
    view.isZoomEnabled = zoomEnabled
    view.isRotateEnabled = rotateEnabled
    applyUserLocation()
    if regionApplied != region {
      // The first region shows at once; later ones animate as a user would expect.
      view.setRegion(coordinateRegion(region), animated: regionApplied != nil)
      regionApplied = region
    }
    if markersChanged {
      markersChanged = false
      view.removeAnnotations(view.annotations.filter { $0 is Pin })
      view.addAnnotations(
        markers.map { marker in
          let pin = Pin()
          pin.id = marker.id
          pin.coordinate = CLLocationCoordinate2D(latitude: marker.latitude, longitude: marker.longitude)
          pin.title = marker.title
          pin.subtitle = marker.subtitle
          return pin
        })
    }
  }

  private func applyUserLocation() {
    guard showsUserLocation else {
      view.showsUserLocation = false
      permissionReported = false
      return
    }
    // Showing the user without access would make MapKit prompt; report instead.
    switch CLLocationManager().authorizationStatus {
    case .authorizedAlways, .authorizedWhenInUse: view.showsUserLocation = true
    default: reportPermission()
    }
  }

  func animateTo(region: NativeRegion, durationMs: Double) throws {
    let target = coordinateRegion(region)
    let apply = {
      if durationMs <= 0 { return self.view.setRegion(target, animated: false) }
      UIView.animate(withDuration: durationMs / 1000) { self.view.setRegion(target, animated: true) }
    }
    if Thread.isMainThread { apply() } else { DispatchQueue.main.async(execute: apply) }
  }
}

/// MapKit needs no key or service, so a map can always show on iOS.
final class HybridMaps: HybridMapsSpec {
  func provider() throws -> String { "apple" }
  func unavailableReason() throws -> String? { nil }
}
