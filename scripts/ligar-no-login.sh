#!/bin/bash
# Faz o servidor do Jarvis subir sozinho quando você entra no Mac (um agente do launchd).
# Desligar: scripts/ligar-no-login.sh --desligar
# Só escrever o arquivo (vale no próximo login, sem reiniciar agora): scripts/ligar-no-login.sh --so-arquivo
set -euo pipefail
cd "$(dirname "$0")/.."
RAIZ="$(pwd)"
ROTULO="local.jarvis.servidor"
PLIST="$HOME/Library/LaunchAgents/$ROTULO.plist"
BUN="$HOME/.bun/bin/bun"

if [[ "${1:-}" == "--desligar" ]]; then
  launchctl bootout "gui/$(id -u)/$ROTULO" 2>/dev/null || true
  rm -f "$PLIST"
  echo "Jarvis não sobe mais sozinho."
  exit 0
fi

[[ -x "$BUN" ]] || { echo "Bun não encontrado em $BUN. Instale com: curl -fsSL https://bun.sh/install | bash"; exit 1; }
mkdir -p "$RAIZ/dados" "$HOME/Library/LaunchAgents"

cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$ROTULO</string>
  <key>ProgramArguments</key>
  <array><string>$BUN</string><string>run</string><string>server/index.ts</string></array>
  <key>WorkingDirectory</key><string>$RAIZ</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>$HOME/.local/bin:$HOME/.bun/bin:/usr/local/bin:/usr/bin:/bin</string>
    <key>HOME</key><string>$HOME</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$RAIZ/dados/servidor.log</string>
  <key>StandardErrorPath</key><string>$RAIZ/dados/servidor.log</string>
</dict>
</plist>
EOF

if [[ "${1:-}" == "--so-arquivo" ]]; then echo "Vale a partir do próximo login."; exit 0; fi

launchctl bootout "gui/$(id -u)/$ROTULO" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Pronto: o Jarvis sobe sozinho no login. Abra http://localhost:8740"
