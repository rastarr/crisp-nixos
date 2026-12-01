# Dev shell for `npm run tauri dev`. cargo is provided via nixpkgs so no
# rustup is needed on NixOS.
{
  mkShell,
  nodejs,
  rustc,
  cargo,
  rust-analyzer,
  clippy,
  rustfmt,
  pkg-config,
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
}:

mkShell {
  packages = [
    nodejs
    rustc
    cargo
    rust-analyzer
    clippy
    rustfmt
    pkg-config
    glib
    gobject-introspection
    gtk3
    webkitgtk_4_1
    cairo
    gdk-pixbuf
    pango
    librsvg
    libsoup_3
    dbus
    libayatana-appindicator
    glib-networking
  ];

  shellHook = ''
    export GIO_MODULE_DIR="${glib}/lib/gio/modules/"
  '';
}
