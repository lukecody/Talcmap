// macOS uses Core Location directly. Browser and WebView2 clients use navigator.geolocation.
#[tauri::command]
pub async fn current_location() -> Result<[f64; 3], String> {
  #[cfg(target_os = "macos")]
  return tauri::async_runtime::spawn_blocking(mac::locate).await.map_err(|e| e.to_string())?;
  #[cfg(not(target_os = "macos"))]
  Err("Use the browser location service on this platform.".into())
}

#[cfg(target_os = "macos")]
mod mac {
  use objc2::{define_class, msg_send, runtime::ProtocolObject, AnyThread, DefinedClass};
  use objc2_core_location::{
    CLAuthorizationStatus as Auth, CLLocation, CLLocationManager, CLLocationManagerDelegate,
  };
  use objc2_foundation::{NSArray, NSDate, NSError, NSObject, NSObjectProtocol, NSRunLoop};
  use std::{
    cell::Cell,
    time::{Duration, Instant},
  };

  type Fix = Result<[f64; 3], &'static str>;
  define_class!(
    #[unsafe(super(NSObject))]
    #[name = "TalcmapLocationDelegate"]
    #[ivars = Cell<Option<Fix>>]
    struct Delegate;

    unsafe impl NSObjectProtocol for Delegate {}
    unsafe impl CLLocationManagerDelegate for Delegate {
      #[unsafe(method(locationManager:didUpdateLocations:))]
      fn updated(&self, _manager: &CLLocationManager, locations: &NSArray<CLLocation>) {
        if let Some(fix) = locations.lastObject() {
          // SAFETY: Core Location supplies a live CLLocation on this manager's run loop.
          unsafe {
            let at = fix.coordinate();
            let accuracy = fix.horizontalAccuracy();
            if accuracy >= 0.0 && fix.timestamp().timeIntervalSinceNow().abs() < 60.0 {
              self.ivars().set(Some(Ok([at.longitude,at.latitude,accuracy])));
            }
          }
        }
      }
      #[unsafe(method(locationManager:didFailWithError:))]
      fn failed(&self, _manager: &CLLocationManager, error: &NSError) {
        if error.code() != 0 {
          self.ivars().set(Some(Err("Location unavailable. Check Location Services in System Settings.")));
        }
      }
    }
  );

  pub fn locate() -> Result<[f64; 3], String> {
    // SAFETY: create, run and stop the manager and its retained delegate on one worker
    // run loop. Neither object leaves the thread. Only the first fresh fix is returned.
    unsafe {
      let delegate = Delegate::alloc().set_ivars(Cell::new(None));
      let delegate: objc2::rc::Retained<Delegate> = msg_send![super(delegate), init];
      let manager = CLLocationManager::new();
      manager.setDelegate(Some(ProtocolObject::from_ref(&*delegate)));
      if manager.authorizationStatus() == Auth::NotDetermined {
        manager.requestWhenInUseAuthorization();
      }
      let run_loop = NSRunLoop::currentRunLoop();
      let start = Instant::now();
      let mut started = false;
      let result = loop {
        match manager.authorizationStatus() {
          Auth::Denied | Auth::Restricted => {
            break Err("Allow Talcmap in System Settings → Privacy & Security → Location Services.")
          }
          Auth::AuthorizedAlways | Auth::AuthorizedWhenInUse if !started => {
            started = true;
            manager.startUpdatingLocation();
          }
          _ => {}
        }
        if let Some(result) = delegate.ivars().take() {
          break result;
        }
        if start.elapsed() > Duration::from_secs(30) {
          break Err("No location fix. Check Location Services or search for a place.");
        }
        run_loop.runUntilDate(&NSDate::dateWithTimeIntervalSinceNow(0.2));
      };
      if started {
        manager.stopUpdatingLocation();
      }
      manager.setDelegate(None);
      result.map_err(str::to_owned)
    }
  }
}
