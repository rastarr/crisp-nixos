# Builds the Tauri app: npm builds the frontend (dist/), then cargo builds
# the Rust shell which embeds dist/ at compile time via tauri-codegen.
{
  lib,
  rustPlatform,
  fetchNpmDeps,
  nodejs,
  npmHooks,
  pkg-config,
  wrapGAppsHook3,
  glib,
  gobject-introspection,
  gtk3,
  webkitgtk_4_1,
  cairo,
  gdk-pixbuf,
  pango,
  librsvg,
  libsoup_3,
  dbus,
  libayatana-appindicator,
  glib-networking,
  cacert,
  xdg-utils,
}:

let
  # Drop dev junk so store source and the npm-deps fetch stay small.
  src = lib.cleanSourceWith {
    src = lib.cleanSource ./..;
    filter =
      path: type:
      !(
        type == "directory" && (lib.hasSuffix "node_modules" path || lib.hasSuffix "target" path)
      );
  };
in

rustPlatform.buildRustPackage {
  pname = "crisp-nixos";
  version = "0.4.0";

  inherit src;
  cargoRoot = "src-tauri";
  buildAndTestSubdir = "src-tauri";
  # Compiles tauri with custom-protocol so the release binary embeds
  # dist/ instead of loading the Vite devUrl.
  buildFeatures = [ "custom-protocol" ];
  cargoLock.lockFile = ../src-tauri/Cargo.lock;

  npmDeps = fetchNpmDeps {
    inherit src;
    hash = "sha256-N1fXF93Uus5SvowoPPY55+KrXB++nvVCKA/kUEKT+3E=";
  };

  nativeBuildInputs = [
    nodejs
    npmHooks.npmConfigHook
    pkg-config
    wrapGAppsHook3
    gobject-introspection
  ];

  buildInputs = [
    glib
    gtk3
    webkitgtk_4_1
    cairo
    gdk-pixbuf
    pango
    librsvg
    libsoup_3
    dbus
    libayatana-appindicator
    # Provides libgiognutls.so; without it the WebKit webview has no TLS,
    # so any https image/fetch inside the page fails. The package's setup
    # hook adds its gio/modules to GIO_EXTRA_MODULES in the wrapper.
    glib-networking
  ];

  # libappindicator-sys dlopen()s libayatana-appindicator3 at runtime for the
  # tray icon, and our binary carries no RUNPATH, so put the lib on
  # LD_LIBRARY_PATH. The gapps hook resets gappsWrapperArgs at load time, so
  # append to it in preFixup (the wrap itself runs later, in fixupOutputHooks).
  preFixup = ''
    gappsWrapperArgs+=(--prefix LD_LIBRARY_PATH : "${lib.makeLibraryPath [ libayatana-appindicator ]}")
    # WebKit's network process needs the glib-networking TLS/gnutls GIO
    # module; without it every https request inside the webview fails
    # (broken images, and the generic "websocket error" seen earlier).
    gappsWrapperArgs+=(--prefix GIO_EXTRA_MODULES : "${glib-networking}/lib/gio/modules")
    gappsWrapperArgs+=(--set-default SSL_CERT_FILE "${cacert}/etc/ssl/certs/ca-bundle.crt")
    # Links in messages open in the system browser via xdg-open.
    gappsWrapperArgs+=(--prefix PATH : "${lib.makeBinPath [ xdg-utils ]}")
  '';

  # Runs at the source root: produce dist/ so tauri's build script can embed
  # it. buildAndTestSubdir is entered after preBuild.
  preBuild = ''
    export HOME=$(mktemp -d)
    if [ ! -f package.json ]; then cd ..; fi
    npm run build
  '';

  meta = {
    description = "Crisp operator inbox desktop client for NixOS";
    homepage = "https://github.com/rastarr/crisp-nixos";
    license = lib.licenses.mit;
    mainProgram = "crisp-nixos";
    platforms = lib.platforms.linux;
  };
}
