#!/bin/sh
# Запускает команду с «обычным» Node.js.
#
# Зачем: если первым в PATH стоит node из ChatGPT.app
# (/Applications/ChatGPT.app/Contents/Resources/node), он не умеет загружать
# нативные модули (SWC, Tailwind, SQLite) — у него включена проверка подписи
# библиотек. В этом случае подставляем Node из Homebrew.
case "$(command -v node 2>/dev/null)" in
  */ChatGPT.app/*)
    for dir in /opt/homebrew/bin /usr/local/bin; do
      if [ -x "$dir/node" ]; then
        PATH="$dir:$PATH"
        export PATH
        break
      fi
    done
    ;;
esac

exec "$@"
