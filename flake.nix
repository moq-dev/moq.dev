{
  description = "moq.dev - the Media over QUIC blog and demos";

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
        { pkgs, mkShell, ... }:
        {
          # Astro and Vite rely on Node even when launched with Bun.
          shell.packages = [
            pkgs.nodejs_24
            # tools/rind/refresh.ts reads the benchmark report with python3.
            pkgs.python3
          ];

          devShells.art = mkShell (
            {
              packages = with pkgs; [
                bun
                nodejs_24
                just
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
            }
          );
        };
    };
}
