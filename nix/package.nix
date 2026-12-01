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
  version = "0.2.0";

  inherit src;
  cargoRoot = "src-tauri";
  buildAndTestSubdir = "src-tauri";
  # Compiles tauri with custom-protocol so the release binary embeds
  # dist/ instead of loading the Vite devUrl.
  buildFeatures = [ "custom-protocol" ];
  cargoLock.lockFile = ../src-tauri/Cargo.lock;

  npmDeps = fetchNpmDeps {
    inherit src;
    hash = "sha256-zu55Tl3/vgvenip0+AWbgf/vLf1jGyWpxIhCvJhQK3o=";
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
  ];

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
