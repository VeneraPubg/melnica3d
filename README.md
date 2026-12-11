# Мельница — Three.js

Low-poly мельница из `melnica.blend` (Blender 5.3.1), адаптированная под веб.

**Превью:** `node server.mjs` → http://localhost:5182

> Открывать нужно через `node server.mjs`, а не двойным кликом по `index.html`:
> браузер блокирует ES-модули и importmap с `file://`. Если страница была открыта
> раньше, обновите её с `Ctrl+F5` (сброс кэша).

## Что внутри

```
melnica_animated.glb   сцена из melnica.blend + вращение лопастей, для three.js (~125 КБ)
index.html             страница, importmap на локальный three.js r180
viewer.js              сцена three.js: свет, тени, орбитальная камера, AnimationMixer
style.css              HUD и панель управления
server.mjs             статический сервер для превью
vendor/                three.module.js, three.core.js, OrbitControls, GLTFLoader, RoomEnvironment
```

## Сцена

| Объект | Описание |
| --- | --- |
| `Podium` | подиум 10×10: трава, красная земля, дорожка |
| `Mill_Tower_Bottom` / `Mill_Band` / `Mill_Tower_Top` / `Mill_Roof` | башня с белым поясом и крышей |
| `Mill_Hub` + `Mill_Blade_1…4` | ступица и 4 лопасти (дети ступицы) |
| `Pine_Tree`, `Pine_Tree.001 … .009` | 9 ёлок по краям |

Материалы — плоские PBR (Base Color + Roughness) из Blender, без текстур.
Свет, небо, туман и тени в three.js создаются заново (в .blend камеры и света нет).

## Анимация

Клип `Mill_HubAction`: полный оборот лопастей, кадры 0–20 при 24 fps (≈ 0.83 с),
линейная интерполяция, бесшовный цикл. В `viewer.js` все клипы склеиваются в один
`MelnicaLoop`, дорожки перепривязываются по UUID (имена вроде `Pine_Tree.001`
three.js ломает на слэши).

Лопасти в Blender повёрнуты вокруг своей локальной оси Z, а ступица крутится вокруг
локальной Y — поэтому в `viewer.js` каждая лопасть дополнительно развёрнута на 90°
вокруг размаха, чтобы лежать в плоскости вращения.

## Как пересобрать GLB

Исходный файл: `C:\Users\User\Desktop\3D models\melnica.blend`.

```bash
# 1) ключи вращения ступицы (один оборот за 20 кадров) + экспорт
blender -b melnica.blend --python export_legacy.py
```

Скрипт: создаёт/обновляет действие `Mill_Hub` (`rotation_euler[1]`: `-2π → 0` на кадрах
0…20, LINEAR), затем экспортирует `File → Export → glTF 2.0` в режиме
`Animation Mode = Actions`, `Force Sampling`, без камер и света, Y-up, apply modifiers.
Затем положить полученный `.glb` рядом с `index.html` под именем `melnica_animated.glb`.

> Примечание: в самом `melnica.blend` вращение ступицы запечено кривыми Безье с
> неравномерной скоростью (и лишним полуоборотом), поэтому ключи заменяются на
> равномерный оборот.
