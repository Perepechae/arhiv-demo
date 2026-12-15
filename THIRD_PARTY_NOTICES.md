# Сторонние компоненты и лицензии

Эта ведомость составлена 15 декабря 2026 года по фактически установленному дереву `npm ls --omit=dev --all --json`, файлам `package.json` и оригинальным лицензиям соответствующих пакетов в `node_modules/`.

**Лицензия на сам проект ARHIV и его авторский дизайн этим документом не назначается.** MIT, ISC и OFL ниже относятся к указанным сторонним компонентам. Предоставленные пользователем макеты, оригинальный дизайн, название и материалы ARHIV не переиздаются автоматически под лицензиями зависимостей. Права на эти материалы определяются их правообладателями; данная ведомость не предоставляет дополнительных прав на них.

## Установленные пакеты

Тексты по ссылкам скопированы из установленных пакетов побайтно: без перевода, изменения формулировок, дат, имён авторов и переносов строк. Исходные пути, размеры и SHA-256 каждой копии записаны в [licenses/manifest.json](licenses/manifest.json).

| Пакет               | Установленная версия | Лицензия                                             | Оригинальный текст                                 | Назначение                                          |
| ------------------- | -------------------- | ---------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------- |
| `react`             | 19.3.1               | MIT                                                  | [LICENSE](licenses/react/LICENSE)                  | Компоненты интерфейса                               |
| `react-dom`         | 19.3.1               | MIT                                                  | [LICENSE](licenses/react-dom/LICENSE)              | Отрисовка React в браузере                          |
| `scheduler`         | 0.28.0               | MIT                                                  | [LICENSE](licenses/scheduler/LICENSE)              | Зависимость `react-dom`                             |
| `react-router-dom`  | 7.18.7               | MIT                                                  | [LICENSE.md](licenses/react-router-dom/LICENSE.md) | Маршрутизация интерфейса                            |
| `react-router`      | 7.18.7               | MIT                                                  | [LICENSE.md](licenses/react-router/LICENSE.md)     | Зависимость `react-router-dom`                      |
| `cookie`            | 1.1.1                | MIT                                                  | [LICENSE](licenses/cookie/LICENSE)                 | Зависимость `react-router`                          |
| `set-cookie-parser` | 2.7.3                | MIT                                                  | [LICENSE](licenses/set-cookie-parser/LICENSE)      | Зависимость `react-router`                          |
| `@fontsource/inter` | 5.3.2                | OFL-1.1                                              | [LICENSE](licenses/fontsource-inter/LICENSE)       | Локальные файлы шрифта Inter                        |
| `lucide-react`      | 1.92.0               | ISC; MIT для перечисленных в лицензии иконок Feather | [LICENSE](licenses/lucide-react/LICENSE)           | SVG-иконки                                          |
| `qrcode.react`      | 4.2.0                | ISC; встроенный QR Code Generator — MIT              | [LICENSE](licenses/qrcode.react/LICENSE)           | Компоненты QR-кода; вложенная лицензия описана ниже |
| `zod`               | 4.6.7                | MIT                                                  | [LICENSE](licenses/zod/LICENSE)                    | Проверка структуры состояния                        |
| `@types/react`      | 19.2.7               | MIT                                                  | [LICENSE](licenses/types-react/LICENSE)            | Установленный optional peer для типов React         |
| `csstype`           | 3.2.4                | MIT                                                  | [LICENSE](licenses/csstype/LICENSE)                | Типы CSS, зависимость `@types/react`                |

В таблицу включены 13 уникальных пакетов установленного production/peer-дерева. `@types/react` и `csstype` входят в это дерево как типовые зависимости; они не обозначены здесь как исполняемый код браузера. Остальные инструменты разработки и тестирования из `devDependencies` не входят в область этой ведомости. Таблица описывает установленные зависимости; она не утверждает, что весь код каждого пакета включён в итоговый JavaScript после сборки.

## Вложенные лицензии и шрифт

### Lucide и Feather

Оригинальный [LICENSE пакета lucide-react](licenses/lucide-react/LICENSE) содержит две части: ISC для Lucide и отдельные условия MIT с перечнем иконок, происходящих из Feather. Сохранён весь файл, включая оба уведомления об авторских правах и перечень иконок. Значение `license: ISC` из `package.json` не использовано для удаления вложенной части MIT.

### QR Code Generator / Project Nayuki

Установленный `qrcode.react@4.2.0` включает QR Code Generator. Его `LICENSE` и README указывают MIT для этого компонента, а `lib/esm/index.js` содержит исходное уведомление с авторством Project Nayuki и SPDX `MIT`. Полного файла `src/third-party/qrcodegen/LICENSE` в установленном npm-пакете нет.

Поэтому полный текст получен из официального репозитория `zpao/qrcode.react` для **того же тега `v4.2.0`**, с разрешением тега до конкретного commit. Он сохранён без изменений в [qrcodegen-LICENSE](licenses/qrcode.react/qrcodegen-LICENSE). Исходный заголовок из установленного JS отдельно сохранён в [qrcodegen-NOTICE.txt](licenses/qrcode.react/qrcodegen-NOTICE.txt).

| Проверяемое поле            | Значение                                                                                                                                                                        |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Компонент                   | QR Code generator library (TypeScript), встроенный в `qrcode.react@4.2.0`                                                                                                       |
| Лицензия                    | MIT                                                                                                                                                                             |
| Правообладатель в оригинале | Project Nayuki                                                                                                                                                                  |
| Официальный тег             | [v4.2.0](https://github.com/zpao/qrcode.react/tree/v4.2.0)                                                                                                                      |
| Объект аннотированного тега | `7f78665582c289aeb598000d12ef0860696360d1`                                                                                                                                      |
| Commit этого тега           | `f91d2bdcc39def6c5c77178743a44f935a740992`                                                                                                                                      |
| Источник полного текста     | [src/third-party/qrcodegen/LICENSE в закреплённом commit](https://github.com/zpao/qrcode.react/blob/f91d2bdcc39def6c5c77178743a44f935a740992/src/third-party/qrcodegen/LICENSE) |
| Git blob SHA                | `4f9a9faadf46c10308b6a96c56704d112748159d`                                                                                                                                      |
| SHA-256 сохранённого файла  | `ba5a977288ff7463c51ea0cc5bf5a34372707985655c1ccc054f2a0caa3d9bff`                                                                                                              |
| Размер                      | 1147 байт                                                                                                                                                                       |

Это единственный полный текст в подборке, полученный не из установленного `node_modules/`: источник и причина дополнения зафиксированы в manifest. Отдельная версия генератора не выдумана — он обозначен как встроенный компонент проверенной версии `qrcode.react`.

### Inter / Fontsource

[LICENSE из @fontsource/inter](licenses/fontsource-inter/LICENSE) содержит авторское уведомление The Inter Project Authors и полный текст SIL Open Font License 1.1. Эта лицензия сохранена для распространяемых файлов шрифта; она не заменена лицензией JavaScript-проекта и не назначена дизайну ARHIV.

## Происхождение и сохранность текстов

[licenses/manifest.json](licenses/manifest.json) содержит установленные имена и версии пакетов, их объявленную лицензию, исходный путь, путь копии, длину и SHA-256. Для вложенного генератора QR дополнительно записаны URL, тег, commit, Git blob SHA и сведения о неизменённом уведомлении из установленного JS.

Все 13 полных локальных текстов сопоставлены с оригиналами по байтам. Для полного текста Nayuki проверено соответствие Git blob SHA, возвращённому официальным репозиторием. Эти файлы следует сохранять вместе с распространяемыми сторонними компонентами; размещение данной папки в репозитории само по себе не изменяет конфигурацию сборки и публикации.
