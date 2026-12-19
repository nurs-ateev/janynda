# JANYNDA — Сборка для Android и iOS (Capacitor)

Нативные проекты сгенерированы в папках:
- `android/` — проект Android (Gradle)
- `ios/` — проект iOS (Xcode + Swift Package Manager)

## 1. Обновление веб-части в нативных проектах
После любых правок в папке `public/` выполните синхронизацию:

```bash
npm run cap:sync
```

## 2. Автоматическая сборка Android APK через GitHub Actions
В проекте настроен готовый workflow [build-android.yml](file:///data/data/com.termux/files/home/janynda/.github/workflows/build-android.yml) (Node.js 24 + Java 21 + Android SDK + `./gradlew assembleDebug`):
1. Загрузите проект на GitHub (в ветку `main` или `master`).
2. Откройте вкладку **Actions** → **Build Android APK** (можно также запустить вручную через **Run workflow**).
3. После завершения сборки скачайте артефакт **`janynda-android-debug-apk`** (`app-debug.apk`) прямо на телефон.

## 3. Локальная сборка Android (APK / AAB)
Требуется **Android Studio** (или Android SDK + JDK 17+) на компьютере:
1. Откройте папку `android/` в **Android Studio** (или выполните `npx cap open android`).
2. Дождитесь синхронизации Gradle.
3. Запустите на эмуляторе/телефоне (`Run`) или соберите APK:
   ```bash
   cd android
   ./gradlew assembleDebug
   ```
   Готовый файл появится в `android/app/build/outputs/apk/debug/app-debug.apk`.
4. В эмуляторе Android приложение по умолчанию подключается к локальному серверу по адресу `http://10.0.2.2:3000`. Для реального телефона откройте вкладку **Профиль** и укажите IP-адрес компьютера с запущенным сервером (или домен продакшн-API).

## 3. Сборка iOS (iPhone / iPad)
Требуется **macOS + Xcode 15+**:
1. Откройте проект `ios/App/App.xcodeproj` (или `ios/App/App.xcworkspace` при наличии) в **Xcode**.
2. В разделе **Signing & Capabilities** выберите свою команду разработчика Apple (Team) и при необходимости измените `Bundle Identifier` (`app.janynda.mobile`).
3. Выберите симулятор iPhone или подключённый iPhone и нажмите **Run** (`Cmd + R`).
4. В симуляторе iOS приложение по умолчанию подключается к `http://localhost:3000`.
