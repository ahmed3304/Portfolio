import * as THREE from "three";
import Experience from "../Experience.js";
import GSAP from "gsap";
import { RectAreaLightHelper } from "three/examples/jsm/helpers/RectAreaLightHelper.js";

// Lamp glow (dark mode) ------------------------------------------------
// A warm point light inside the lamp + an emissive glow on the lamp itself.
// It follows the page's dark-theme class directly (no other file needed) and
// stays off until the lamp pops in on the third scroll section.
const LAMP_GLOW = {
    debugAlwaysOn: false, // true = glow immediately, ignoring theme and scroll (for testing)
    lightColor: 0xffd9a0, // warm white. Use 0xffffff for a neutral light
    lightIntensity: 2.5, // strength of the light; lower = subtler pool of light
    glassColor: 0xffc46b, // emissive colour of the "fdsa" material (the lamp's glass)
    glassIntensity: 1.6, // how bright the glass gets
    bodyColor: 0xffb870, // emissive colour of the rest of the lamp
    bodyIntensity: 0, // how much the rest of the lamp lifts (0 = none)
    fadeSpeed: 0.08, // fade in/out speed per frame (higher = faster)
};

export default class Room {
    constructor() {
        this.experience = new Experience();
        this.scene = this.experience.scene;
        this.resources = this.experience.resources;
        this.time = this.experience.time;
        this.room = this.resources.items.room;
        this.actualRoom = this.room.scene;
        this.roomChildren = {};

        this.lerp = {
            current: 0,
            target: 0,
            ease: 0.1,
        };

        this.setModel();
        this.setAnimation();
        this.onMouseMove();
    }

    setModel() {
        this.actualRoom.children.forEach((child) => {
            child.castShadow = true;
            child.receiveShadow = true;

            if (child instanceof THREE.Group) {
                child.children.forEach((groupchild) => {
                    groupchild.castShadow = true;
                    groupchild.receiveShadow = true;
                });
            }

            // console.log(child);

            if (child.name === "Aquarium") {
                // console.log(child);
                child.children[0].material = new THREE.MeshPhysicalMaterial();
                child.children[0].material.roughness = 0;
                child.children[0].material.color.set(0x549dd2);
                child.children[0].material.ior = 3;
                child.children[0].material.transmission = 1;
                child.children[0].material.opacity = 1;
            }

            if (child.name === "Computer") {
                child.children[1].material = new THREE.MeshBasicMaterial({
                    map: this.resources.items.screen,
                });
            }

            if (child.name === "Mini_Floor") {
                child.position.x = -0.289521;
                child.position.z = 8.83572;
            }

            // if (
            //     child.name === "Mailbox" ||
            //     child.name === "Lamp" ||
            //     child.name === "FloorFirst" ||
            //     child.name === "FloorSecond" ||
            //     child.name === "FloorThird" ||
            //     child.name === "Dirt" ||
            //     child.name === "Flower1" ||
            //     child.name === "Flower2"
            // ) {
            //     child.scale.set(0, 0, 0);
            // }

            child.scale.set(0, 0, 0);
            if (child.name === "Cube") {
                // child.scale.set(1, 1, 1);
                child.position.set(0, -1, 0);
                child.rotation.y = Math.PI / 4;
            }

            this.roomChildren[child.name.toLowerCase()] = child;
        });

        const width = 0.5;
        const height = 0.7;
        const intensity = 1;
        const rectLight = new THREE.RectAreaLight(
            0xffffff,
            intensity,
            width,
            height
        );
        rectLight.position.set(7.68244, 7, 0.5);
        rectLight.rotation.x = -Math.PI / 2;
        rectLight.rotation.z = Math.PI / 4;
        this.actualRoom.add(rectLight);

        this.roomChildren["rectLight"] = rectLight;

        this.setLampLight();

        // const rectLightHelper = new RectAreaLightHelper(rectLight);
        // rectLight.add(rectLightHelper);
        // console.log(this.room);

        this.scene.add(this.actualRoom);
        this.actualRoom.scale.set(0.11, 0.11, 0.11);
    }

    setLampLight() {
        const lamp = this.roomChildren.lamp;
        if (!lamp) {
            console.warn("[lamp] no node named 'Lamp' in the model, nothing to light");
            return;
        }

        // 0 = off, 1 = fully lit. Follows the dark-theme class in update()
        this.lampGlow = {
            value: document.body.classList.contains("dark-theme") ? 1 : 0,
        };

        // Collect the lamp's materials and find the centre of its geometry.
        // (The lamp is at scale 0 right now, so read the geometry directly.)
        const box = new THREE.Box3();
        this.lampMaterials = [];
        lamp.traverse((obj) => {
            if (!obj.isMesh) return;
            obj.geometry.computeBoundingBox();
            box.union(obj.geometry.boundingBox);
            if (!this.lampMaterials.includes(obj.material)) {
                this.lampMaterials.push(obj.material);
            }
        });
        const center = box.isEmpty()
            ? new THREE.Vector3(0, 1, 0)
            : box.getCenter(new THREE.Vector3());
        center.applyQuaternion(lamp.quaternion).add(lamp.position);

        // Emissive glow, starts off
        this.lampMaterials.forEach((material) => {
            if (!material.emissive) return;
            const isGlass = material.name === "fdsa";
            material.emissive.set(
                isGlass ? LAMP_GLOW.glassColor : LAMP_GLOW.bodyColor
            );
            material.emissiveIntensity = 0;
            material.userData.glowMax = isGlass
                ? LAMP_GLOW.glassIntensity
                : LAMP_GLOW.bodyIntensity;
        });

        // Point light (decay 2 = physically correct, matches the renderer)
        this.lampLight = new THREE.PointLight(LAMP_GLOW.lightColor, 0, 0, 2);
        this.lampLight.name = "LampLight";
        this.lampLight.position.copy(center);
        this.actualRoom.add(this.lampLight);

        // For testing in the browser console, e.g. __lamp.glow.value = 1
        window.__lamp = { glow: this.lampGlow, light: this.lampLight, lamp };
        console.info(
            "[lamp] ready. light at",
            center.toArray().map((n) => +n.toFixed(2)),
            "| materials:",
            this.lampMaterials.map((m) => m.name)
        );
    }

    // Optional hook (World.js may call it). The glow itself follows the
    // body's dark-theme class in update(), so this only logs.
    switchTheme(theme) {
        console.info("[lamp] theme ->", theme);
    }

    setAnimation() {
        this.mixer = new THREE.AnimationMixer(this.actualRoom);
        this.swim = this.mixer.clipAction(this.room.animations[0]);
        this.swim.play();
    }

    onMouseMove() {
        window.addEventListener("mousemove", (e) => {
            this.rotation =
                ((e.clientX - window.innerWidth / 2) * 2) / window.innerWidth;
            this.lerp.target = this.rotation * 0.05;
        });
    }

    resize() {}

    update() {
        this.lerp.current = GSAP.utils.interpolate(
            this.lerp.current,
            this.lerp.target,
            this.lerp.ease
        );

        this.actualRoom.rotation.y = this.lerp.current;

        this.mixer.update(this.time.delta * 0.0009);

        if (this.lampLight) {
            const lampScale = this.roomChildren.lamp.scale.x;
            if (!this.lampSeen && lampScale > 0.01) {
                this.lampSeen = true;
                console.info("[lamp] lamp is now visible");
            }

            // Fade toward on (dark theme) or off (light theme)
            const dark = document.body.classList.contains("dark-theme");
            this.lampGlow.value +=
                ((dark ? 1 : 0) - this.lampGlow.value) * LAMP_GLOW.fadeSpeed;

            // 0 until the lamp pops in on the third section
            const glow = LAMP_GLOW.debugAlwaysOn
                ? 1
                : lampScale * this.lampGlow.value;

            // Distances shrink with the room's scale, and a point light falls
            // off with distance squared, so scale by s*s to look the same at
            // every zoom level.
            const s = this.actualRoom.scale.x;
            this.lampLight.intensity = LAMP_GLOW.lightIntensity * s * s * glow;

            this.lampMaterials.forEach((material) => {
                if (material.emissive) {
                    material.emissiveIntensity = material.userData.glowMax * glow;
                }
            });
        }
    }
}
