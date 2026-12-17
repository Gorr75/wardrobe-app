import Capacitor
import CoreLocation
import Foundation

/// One-shot When In Use location for the map locate button.
/// The web view must not call navigator.geolocation; that prompt says "localhost".
@objc(BoutiqueLocationPlugin)
public class BoutiqueLocationPlugin: CAPPlugin, CAPBridgedPlugin, CLLocationManagerDelegate {
    public let identifier = "BoutiqueLocationPlugin"
    public let jsName = "BoutiqueLocation"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "currentLocation", returnType: CAPPluginReturnPromise),
    ]

    private let manager = CLLocationManager()
    private var pendingCall: CAPPluginCall?
    private var timeoutItem: DispatchWorkItem?
    private var awaitingAuthorization = false
    private let timeoutSeconds: TimeInterval = 12

    override public func load() {
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyNearestTenMeters
    }

    @objc func currentLocation(_ call: CAPPluginCall) {
        if Thread.isMainThread {
            begin(call)
        } else {
            DispatchQueue.main.async { [weak self] in
                guard let self else {
                    call.reject("Location unavailable", "unavailable")
                    return
                }
                self.begin(call)
            }
        }
    }

    private func begin(_ call: CAPPluginCall) {
        if pendingCall != nil {
            finish(error: "Location unavailable", code: "unavailable")
        }
        switch manager.authorizationStatus {
        case .denied, .restricted:
            call.reject("Location permission denied", "denied")
        case .notDetermined:
            pendingCall = call
            awaitingAuthorization = true
            armTimeout()
            manager.requestWhenInUseAuthorization()
        case .authorizedWhenInUse, .authorizedAlways:
            requestFix(call)
        @unknown default:
            call.reject("Location unavailable", "unavailable")
        }
    }

    private func requestFix(_ call: CAPPluginCall) {
        pendingCall = call
        awaitingAuthorization = false
        armTimeout()
        manager.requestLocation()
    }

    public func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        guard awaitingAuthorization, pendingCall != nil else { return }
        switch manager.authorizationStatus {
        case .authorizedWhenInUse, .authorizedAlways:
            awaitingAuthorization = false
            manager.requestLocation()
        case .denied, .restricted:
            finish(error: "Location permission denied", code: "denied")
        case .notDetermined:
            break
        @unknown default:
            finish(error: "Location unavailable", code: "unavailable")
        }
    }

    public func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let location = locations.last, pendingCall != nil else { return }
        let accuracy = location.horizontalAccuracy
        resolve([
            "lat": location.coordinate.latitude,
            "lng": location.coordinate.longitude,
            "accuracy": accuracy >= 0 ? accuracy : 0,
        ])
    }

    public func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        guard pendingCall != nil else { return }
        let denied = (error as? CLError)?.code == .denied
        if denied {
            finish(error: "Location permission denied", code: "denied")
        } else {
            finish(error: "Location unavailable", code: "unavailable")
        }
    }

    private func armTimeout() {
        timeoutItem?.cancel()
        let work = DispatchWorkItem { [weak self] in
            self?.finish(error: "Location request timed out", code: "timeout")
        }
        timeoutItem = work
        DispatchQueue.main.asyncAfter(deadline: .now() + timeoutSeconds, execute: work)
    }

    private func resolve(_ payload: [String: Any]) {
        let call = pendingCall
        cleanup()
        call?.resolve(payload)
    }

    private func finish(error: String, code: String) {
        let call = pendingCall
        cleanup()
        call?.reject(error, code)
    }

    /// Drops the in-flight request so the delegate cannot resolve a stale call.
    private func cleanup() {
        timeoutItem?.cancel()
        timeoutItem = nil
        pendingCall = nil
        awaitingAuthorization = false
        manager.stopUpdatingLocation()
    }

    deinit {
        timeoutItem?.cancel()
        manager.delegate = nil
        manager.stopUpdatingLocation()
    }
}

/// Registers the location plugin without a new Swift package.
class BoutiqueBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(BoutiqueLocationPlugin())
    }
}
