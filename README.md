# 🌸 Flower Valley — An Immersive 3D Flower Garden

> Step into a beautiful virtual meadow filled with thousands of flowers, butterflies, lush greenery, and a peaceful natural atmosphere.

**Flower Valley** is an interactive 3D garden experience built using React, TypeScript, and Three.js. It creates an immersive virtual environment where users can explore an endless meadow filled with different flower species, animated grass, butterflies, mountains, and dynamic lighting.

The experience combines real-time 3D rendering, procedural botanical geometry, GPU-based animations, and interactive first-person movement to create a relaxing digital garden.

---

## 🌿 Table of Contents

- [Project Overview](#-project-overview)
- [Features](#-features)
- [The Virtual Garden](#-the-virtual-garden)
- [Interactive Controls](#-interactive-controls)
- [Technology Stack](#-technology-stack)
- [Project Architecture](#-project-architecture)
- [Project Structure](#-project-structure)
- [Getting Started](#-getting-started)
- [Installation](#-installation)
- [Environment Configuration](#-environment-configuration)
- [Available Scripts](#-available-scripts)
- [Performance Optimization](#-performance-optimization)
- [Browser Compatibility](#-browser-compatibility)
- [Troubleshooting](#-troubleshooting)
- [Future Enhancements](#-future-enhancements)
- [Contributing](#-contributing)
- [License](#-license)
- [Useful Links](#-useful-links)

---

## 🌷 Project Overview

Flower Valley is designed to provide an immersive experience of exploring a beautiful natural environment directly through a web browser.

Instead of displaying static flower images, the project generates an interactive 3D environment containing:

- Thousands of procedurally positioned flowers.
- Multiple botanical flower species.
- Animated grass and ferns.
- Butterflies with animated flight patterns.
- An endless rolling meadow.
- Distant mountain landscapes.
- Dynamic day and night environments.
- Interactive first-person movement.
- Desktop and mobile controls.

The environment is generated and rendered in real time using Three.js and WebGL.

---

## ✨ Features

### 1. Immersive 3D Garden

- Interactive first-person garden exploration.
- Procedurally generated natural landscapes.
- Endless rolling meadow terrain.
- Detailed botanical environments.
- Distant mountain silhouettes.
- Natural lighting and environmental effects.

### 2. Multiple Flower Species

The garden contains seven different flower categories:

| Flower | Description |
|---|---|
| 🌹 Rose | Beautiful roses with multiple color variations |
| 🌺 Bloom | Colorful meadow flowers |
| 🌷 Tulip | Naturally colored tulips |
| 🌼 Daisy | Soft and elegant daisies |
| 🌻 Sunflower | Golden sunflowers |
| 💜 Lavender | Purple lavender flowers |
| 🌸 Foxglove | Decorative foxglove flowers |

The desktop scene is configured to generate approximately **7,000 flowers** distributed across natural botanical arrangements.

### 3. Dynamic Day and Night Cycle

Experience different lighting environments through an interactive day/night toggle.

- Daytime sunlight.
- Nighttime atmosphere.
- Smooth transitions between day and night.
- Dynamic sky and atmospheric lighting.
- Sun and moon environments.
- Changing environmental illumination.

### 4. Animated Natural Environment

The garden includes:

- Approximately 8,500 grass tufts on desktop.
- Approximately 650 ferns.
- 18 animated butterflies.
- Wind-responsive vegetation.
- Animated flower and grass movement.
- Natural environmental details.

### 5. Interactive Movement

Explore the virtual environment using:

- Keyboard controls.
- Mouse movement.
- Mouse dragging.
- Scroll-based movement.
- Mobile touch joystick.
- Jump functionality.

### 6. Advanced 3D Rendering

The project uses advanced Three.js capabilities:

- Instanced mesh rendering.
- Custom botanical geometries.
- GPU-based shader animations.
- Dynamic lighting.
- Shadow mapping.
- Atmospheric fog.
- Post-processing effects.
- Bloom and vignette effects.

### 7. Responsive Performance

The application adapts rendering quality according to device capabilities.

- Reduced rendering complexity on mobile devices.
- Adaptive pixel ratios.
- Software-rendering detection.
- Optimized shadow settings.
- WebGL context recovery.
- Desktop post-processing where supported.

---

## 🎮 Interactive Controls

### Desktop Controls

| Control | Action |
|---|---|
| `W` / `↑` | Move forward |
| `S` / `↓` | Move backward |
| `A` / `←` | Move left |
| `D` / `→` | Move right |
| `Shift` | Move faster |
| `Space` | Jump |
| Mouse Movement | Look around and steer |
| Mouse Drag | Rotate camera view |
| Mouse Wheel | Move through the environment |
| Day/Night Button | Switch between day and night |

### Mobile Controls

Mobile users can explore using:

- On-screen movement joystick.
- Touch-based camera movement.
- On-screen jump button.
- Day/night toggle.

---

## 🛠️ Technology Stack

| Technology | Purpose | Documentation |
|---|---|---|
| React 19 | Frontend application | [React](https://react.dev/) |
| TypeScript | Type-safe development | [TypeScript](https://www.typescriptlang.org/docs/) |
| Three.js | 3D rendering engine | [Three.js](https://threejs.org/docs/) |
| WebGL | Hardware-accelerated graphics | [WebGL](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API) |
| Vite | Development and build tooling | [Vite](https://vite.dev/guide/) |
| Tailwind CSS 4 | Styling | [Tailwind CSS](https://tailwindcss.com/docs) |
| Lucide React | Icons | [Lucide](https://lucide.dev/) |
| Google GenAI SDK | Gemini integration dependency | [Google GenAI SDK](https://github.com/googleapis/js-genai) |
| Node.js | JavaScript runtime | [Node.js](https://nodejs.org/) |
| npm / Bun | Package management | [npm](https://docs.npmjs.com/) / [Bun](https://bun.sh/docs) |

---

## 🏗️ Project Architecture

Flower Valley uses a component-based React architecture with Three.js responsible for rendering and animating the 3D environment.

The main application is organized into several specialized modules.

| Module | Responsibility |
|---|---|
| `App.tsx` | Main application, rendering, input handling, and animation orchestration |
| `atmosphere.ts` | Sky, sunlight, moonlight, and atmospheric transitions |
| `botanical.ts` | Flower, stem, and botanical geometry generation |
| `gardenProps.ts` | Garden environment objects and their placement |
| `gardenDetails.ts` | Additional environmental details |
| `geometries.ts` | Custom geometry generation, including butterfly wings |
| `gpuShaders.ts` | GPU shader modifications and animation uniforms |
| `physics.ts` | Player movement, collision detection, and jumping |
| `postProcess.ts` | Post-processing shader effects |
| `terrain.ts` | Meadow terrain, mountain ridges, and landscape utilities |

---

## 📁 Project Structure

```text
Flower-ValleY/
│
├── public/
│   └── Static public assets
│
├── src/
│   ├── flowerValley/
│   │   ├── atmosphere.ts
│   │   ├── botanical.ts
│   │   ├── gardenProps.ts
│   │   ├── gardenDetails.ts
│   │   ├── geometries.ts
│   │   ├── gpuShaders.ts
│   │   ├── physics.ts
│   │   ├── postProcess.ts
│   │   └── terrain.ts
│   │
│   ├── App.tsx
│   ├── main.tsx
│   └── index.css
│
├── .env.example
├── .gitignore
├── bun.lock
├── favicon.ico
├── index.html
├── metadata.json
├── package.json
├── tsconfig.json
├── vite.config.ts
│
└── README.md
```

### Important Repository Files

- [Main Application](https://github.com/Perfectionist0001/Flower-ValleY/blob/main/src/App.tsx)
- [Flower Valley Modules](https://github.com/Perfectionist0001/Flower-ValleY/tree/main/src/flowerValley)
- [Frontend Source](https://github.com/Perfectionist0001/Flower-ValleY/tree/main/src)
- [Public Assets](https://github.com/Perfectionist0001/Flower-ValleY/tree/main/public)
- [Package Configuration](https://github.com/Perfectionist0001/Flower-ValleY/blob/main/package.json)
- [Environment Template](https://github.com/Perfectionist0001/Flower-ValleY/blob/main/.env.example)
- [Vite Configuration](https://github.com/Perfectionist0001/Flower-ValleY/blob/main/vite.config.ts)
- [TypeScript Configuration](https://github.com/Perfectionist0001/Flower-ValleY/blob/main/tsconfig.json)

---

## 📋 Prerequisites

Before running Flower Valley, make sure you have:

1. [Node.js](https://nodejs.org/en/download)
2. [npm](https://docs.npmjs.com/)
3. [Git](https://git-scm.com/downloads)
4. A modern browser with WebGL support.
5. A graphics-capable device for the best 3D experience.

You can alternatively use [Bun](https://bun.sh/docs/installation).

---

## 📥 Getting Started

### Step 1: Clone the Repository

```bash
git clone https://github.com/Perfectionist0001/Flower-ValleY.git
```

### Step 2: Navigate to the Project

```bash
cd Flower-ValleY
```

### Step 3: Install Dependencies

Using npm:

```bash
npm install
```

Using Bun:

```bash
bun install
```

### Step 4: Start the Development Server

```bash
npm run dev
```

### Step 5: Open the Application

Visit:

```text
http://localhost:3000
```

Your interactive 3D flower garden should now be running.

---

## 🔐 Environment Configuration

The repository includes an `.env.example` file.

It contains:

```env
GEMINI_API_KEY="MY_GEMINI_API_KEY"
APP_URL="MY_APP_URL"
```

These variables are documented for the Google AI Studio hosting environment:

| Variable | Purpose |
|---|---|
| `GEMINI_API_KEY` | Gemini API authentication |
| `APP_URL` | Hosted application URL |

For the current garden rendering implementation, these variables are not required by the main Three.js scene.

If using the Gemini integration in a future feature, configure the API key securely on the server rather than exposing it in browser code.

---

## 📦 Available Scripts

The commands are defined in `package.json`.

| Command | Description |
|---|---|
| `npm run dev` | Starts the Vite development server on port 3000 |
| `npm run build` | Creates the production build |
| `npm run preview` | Previews the production build |
| `npm run lint` | Runs TypeScript checking |
| `npm run clean` | Removes generated build files |

---

## ⚡ Performance Optimization

Flower Valley uses several techniques to maintain smooth rendering.

### GPU Instancing

The application uses Three.js `InstancedMesh` to render large numbers of repeated objects efficiently.

Instead of creating a separate draw call for every flower or grass tuft, instancing allows many similar objects to share geometry and materials.

### Custom GPU Shaders

Custom shader modifications support:

- Wind-responsive vegetation.
- Flower and grass animation.
- Butterfly movement.
- Environmental lighting.
- Player interaction effects.

### Adaptive Rendering

The application detects mobile devices and software-based WebGL rendering to adjust:

- Flower count.
- Grass count.
- Fern count.
- Butterfly count.
- Pixel ratio.
- Shadow quality.
- Post-processing effects.

### WebGL Context Recovery

The application detects WebGL context loss and displays a recovery message when the graphics context is restored.

---

## 🌐 Browser Compatibility

Flower Valley requires browser support for WebGL.

Recommended browsers:

- [Google Chrome](https://www.google.com/chrome/)
- [Microsoft Edge](https://www.microsoft.com/edge)
- [Mozilla Firefox](https://www.mozilla.org/firefox/)
- [Apple Safari](https://www.apple.com/safari/)

For additional information:

[Check WebGL Browser Support](https://caniuse.com/webgl2)

---

## 🐛 Troubleshooting

### Application Does Not Start

Run:

```bash
npm install
npm run dev
```

Check that Node.js is installed correctly.

### Black Screen or Missing 3D Environment

- Check whether WebGL is enabled.
- Update your graphics drivers.
- Try another modern browser.
- Check the browser developer console.

### Slow Performance

- Close unnecessary browser tabs.
- Use a device with hardware-accelerated graphics.
- Try a desktop browser.
- Ensure hardware acceleration is enabled.

### WebGL Context Lost

Refresh the page if the graphics context cannot recover automatically.

---

## 🔮 Future Enhancements

Potential improvements for Flower Valley:

- Interactive flower planting.
- Custom flower selection and arrangement.
- More botanical species.
- Garden customization.
- Ambient nature sounds.
- Weather and seasonal transitions.
- Rain, snowfall, and fog effects.
- Butterfly interaction.
- Garden photography mode.
- Screenshot and video capture.
- VR exploration support.
- More advanced environmental interactions.

---

## 🤝 Contributing

Contributions, suggestions, and improvements are welcome.

1. Fork the [Flower Valley repository](https://github.com/Perfectionist0001/Flower-ValleY).
2. Create a feature branch.
3. Make your changes.
4. Test the application.
5. Submit a [Pull Request](https://github.com/Perfectionist0001/Flower-ValleY/pulls).

For bugs and feature requests:

[Open a GitHub Issue](https://github.com/Perfectionist0001/Flower-ValleY/issues)

---

## 📄 License

The main application source includes an Apache-2.0 SPDX license header. However, the repository does not currently contain a root-level `LICENSE` file.

For clear licensing and redistribution terms, add the appropriate complete license file to the repository.

Reference: [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0).

---

## 🔗 Useful Links

### Project Resources

- [Flower Valley GitHub Repository](https://github.com/Perfectionist0001/Flower-ValleY)
- [Source Code](https://github.com/Perfectionist0001/Flower-ValleY/tree/main/src)
- [Main Application](https://github.com/Perfectionist0001/Flower-ValleY/blob/main/src/App.tsx)
- [Garden Modules](https://github.com/Perfectionist0001/Flower-ValleY/tree/main/src/flowerValley)
- [Package Configuration](https://github.com/Perfectionist0001/Flower-ValleY/blob/main/package.json)
- [Environment Template](https://github.com/Perfectionist0001/Flower-ValleY/blob/main/.env.example)
- [Report Issues](https://github.com/Perfectionist0001/Flower-ValleY/issues)
- [Pull Requests](https://github.com/Perfectionist0001/Flower-ValleY/pulls)

### 3D Development

- [Three.js Documentation](https://threejs.org/docs/)
- [Three.js Examples](https://threejs.org/examples/)
- [WebGL Documentation](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API)
- [WebGL Fundamentals](https://webglfundamentals.org/)
- [Shader Programming](https://thebookofshaders.com/)

### Frontend Development

- [React Documentation](https://react.dev/)
- [TypeScript Documentation](https://www.typescriptlang.org/docs/)
- [Vite Documentation](https://vite.dev/guide/)
- [Tailwind CSS Documentation](https://tailwindcss.com/docs)
- [Lucide Icons](https://lucide.dev/)

### Development Tools

- [Node.js](https://nodejs.org/)
- [npm](https://docs.npmjs.com/)
- [Bun](https://bun.sh/docs)
- [Git](https://git-scm.com/doc)
- [GitHub Documentation](https://docs.github.com/)
- [Visual Studio Code](https://code.visualstudio.com/docs)

---

<p align="center">
  <strong>🌸 Flower Valley — A Little Piece of Nature in a Digital World 🌸</strong>
  <br><br>
  Explore. Relax. Experience Nature.
  <br><br>
  Made with ❤️, React, TypeScript and Three.js.
</p>
