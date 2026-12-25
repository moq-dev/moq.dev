{
  description = "moq.dev - the blog, moq.pub, and moq.watch";

  inputs = {
    # quest's nixpkgs, so every repository's dev shell gets the same C compiler and mbx
    # shares build scripts, proc-macros, and the crates built on them across repositories.
    nixpkgs.follows = "quest/nixpkgs";
    quest.url = "github:kixel-ai/quest";
  };

  outputs =
    {
      self,
      nixpkgs,
      quest,
      ...
    }:
    # Adds the shared tools (just, Bun, linters), the formatter, and the checks.
    quest.lib.mkFlake {
      inherit self nixpkgs;

      # tsc and Biome run through `bunx`, at the versions package.json pins.
      ts = {
        tsc = false;
        biome = false;
      };

      perSystem =
        { pkgs, ... }:
        {
          shell = {
            packages = with pkgs; [
              # Astro and Vite target node, and parts of their toolchains shell
              # out to it rather than to bun.
              nodejs_24

              # `just trace`, which turns hand-drawn art into SVG.
              imagemagick
              librsvg
              potrace
            ];

            # `just cards` imports Playwright from here rather than node_modules,
            # so the library and its browsers come from the same nixpkgs pin.
            PLAYWRIGHT_NODE_PATH = "${pkgs.playwright-test}/lib/node_modules";
            PLAYWRIGHT_BROWSERS_PATH = pkgs.playwright-driver.browsers;
          }
          # Chromium only, and skip Playwright's host check: it ldd-checks
          # the host even when the Nix browser runs fine. Not
          # `browsers-chromium`, which drops chromium-headless-shell, the
          # binary headless launches resolve to.
          // pkgs.lib.optionalAttrs pkgs.stdenv.hostPlatform.isLinux {
            PLAYWRIGHT_BROWSERS_PATH = pkgs.playwright-driver.browsers.override {
              withFirefox = false;
              withWebkit = false;
            };
            PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = "true";
          };
        };
    };
}
