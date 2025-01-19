import * as THREE from 'https://cdn.skypack.dev/three@0.132.2';
import { SimplexNoise } from 'https://cdn.skypack.dev/three@0.132.2/examples/jsm/math/SimplexNoise.js';
import { MathUtils } from 'https://cdn.skypack.dev/three@0.132.2';

let camera, scene, renderer;
let planet;
let velocity = new THREE.Vector3();
let playerObject;
const GRAVITY = 0.02;
const JUMP_FORCE = 0.5;
const MOVE_SPEED = 0.8;
const PLANET_RADIUS = 1000; 
let onGround = false;
const keysPressed = {};
let targetCameraRotation = new THREE.Quaternion();
const CAMERA_FOLLOW_SPEED = 0.05;
let targetPosition = null;
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();
let grassMesh;
const GRASS_COUNT = 500000;

let cameraRotationOffset = 0; // Camera rotation around player
const CAMERA_ROTATION_SPEED = Math.PI / 6; // Speed of camera rotation per click
const MIN_ROTATION = -Math.PI; // Full rotation allowed in both directions
const MAX_ROTATION = Math.PI;

let windDirection = new THREE.Vector3(1, 0, 0);
let windStrength = 0.2;
let time = 0;
const WIND_CHANGE_SPEED = 0.001;
const GRASS_SWAY_SPEED = 2;
const WIND_GUST_FREQUENCY = 0.1;

function createGrass() {
  // Create a single grass blade geometry
  const grassGeometry = new THREE.PlaneGeometry(2, 8, 1, 4); // Added segments for bending
  grassGeometry.translate(0, 4, 0);

  // Enhanced grass material with wind effect
  const grassMaterial = new THREE.MeshStandardMaterial({
    color: 0x3a9630,
    side: THREE.DoubleSide,
    alphaTest: 0.5,
    transparent: true,
    vertexColors: true
  });

  // Add vertex colors for grass variation
  const colors = new Float32Array(grassGeometry.attributes.position.count * 3);
  for (let i = 0; i < grassGeometry.attributes.position.count; i++) {
    const shade = 0.5 + Math.random() * 0.5;
    colors[i * 3] = shade * 0.23;     // R
    colors[i * 3 + 1] = shade * 0.59; // G
    colors[i * 3 + 2] = shade * 0.19; // B
  }
  grassGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const instancedGrass = new THREE.InstancedMesh(
    grassGeometry,
    grassMaterial,
    GRASS_COUNT
  );

  const noise = new SimplexNoise();
  const dummy = new THREE.Object3D();
  const position = new THREE.Vector3();
  const normal = new THREE.Vector3();
  
  // Store original positions and rotations for animation
  const originalPositions = new Float32Array(GRASS_COUNT * 3);
  const originalRotations = new Float32Array(GRASS_COUNT);
  const heightVariations = new Float32Array(GRASS_COUNT);
  
  for (let i = 0; i < GRASS_COUNT; i++) {
    const phi = Math.random() * Math.PI * 2;
    const theta = Math.random() * Math.PI;
    
    position.setFromSphericalCoords(PLANET_RADIUS + 2, theta, phi);
    normal.copy(position).normalize();
    
    const noiseValue = noise.noise(position.x * 0.001, position.y * 0.001, position.z * 0.001);
    position.add(normal.multiplyScalar(noiseValue * 2));
    
    // Store original position
    originalPositions[i * 3] = position.x;
    originalPositions[i * 3 + 1] = position.y;
    originalPositions[i * 3 + 2] = position.z;
    
    dummy.position.copy(position);
    dummy.lookAt(position.clone().multiplyScalar(2));
    
    const rotation = Math.random() * Math.PI;
    originalRotations[i] = rotation;
    dummy.rotateOnAxis(normal, rotation);
    
    const scale = 0.3 + Math.random() * 0.4;
    heightVariations[i] = scale;
    dummy.scale.set(scale, scale + Math.random() * 0.2, scale);
    
    dummy.updateMatrix();
    instancedGrass.setMatrixAt(i, dummy.matrix);
  }

  instancedGrass.instanceMatrix.needsUpdate = true;
  
  // Add animation properties to the mesh
  instancedGrass.userData = {
    originalPositions,
    originalRotations,
    heightVariations
  };
  
  return instancedGrass;
}

function init() {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 2000);
  
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(0x87ceeb); // Sky blue background
  document.body.appendChild(renderer.domElement);

  // Add lights
  const ambientLight = new THREE.AmbientLight(0x404040);
  scene.add(ambientLight);
  const directionalLight = new THREE.DirectionalLight(0xffffff, 1);
  directionalLight.position.set(1, 1, 1);
  scene.add(directionalLight);

  // Create planet
  const planetGeometry = new THREE.SphereGeometry(PLANET_RADIUS, 128, 128);
  const planetMaterial = new THREE.MeshStandardMaterial({
    color: 0x2d5518,
    roughness: 0.8,
    metalness: 0.2,
    wireframe: false
  });
  planet = new THREE.Mesh(planetGeometry, planetMaterial);
  scene.add(planet);

  // Add grass
  grassMesh = createGrass();
  scene.add(grassMesh);

  // Create player object
  playerObject = new THREE.Object3D();
  playerObject.position.y = PLANET_RADIUS + 5;
  scene.add(playerObject);

  // Set up camera
  camera.position.set(0, PLANET_RADIUS + 30, 60);
  camera.lookAt(playerObject.position);

  // Event listeners
  window.addEventListener('click', onMouseClick, false);
  window.addEventListener('resize', onWindowResize, false);
  document.addEventListener('keydown', event => {
    if (event.code === 'Space' && onGround) {
      const jumpDir = playerObject.position.clone().normalize();
      velocity.add(jumpDir.multiplyScalar(JUMP_FORCE));
      onGround = false;
    }
  });
}

function onMouseClick(event) {
  mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
  mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;

  // Check if click is in bottom portion of screen
  const isBottomThird = event.clientY > (window.innerHeight * 2/3);
  const isLeftSide = event.clientX < (window.innerWidth / 2);
  
  if (isBottomThird) {
    // Handle camera rotation for bottom clicks, now without auto-centering
    if (isLeftSide) {
      cameraRotationOffset = Math.min(cameraRotationOffset + CAMERA_ROTATION_SPEED, MAX_ROTATION);
    } else {
      cameraRotationOffset = Math.max(cameraRotationOffset - CAMERA_ROTATION_SPEED, MIN_ROTATION);
    }
    return; // Don't process movement for rotation clicks
  }

  raycaster.setFromCamera(mouse, camera);
  const intersects = raycaster.intersectObject(planet);

  if (intersects.length > 0) {
    targetPosition = intersects[0].point;
  }
}

function onWindowResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

function updatePlayerPosition() {
  // Apply gravity towards planet center
  const gravityDir = playerObject.position.clone().normalize().negate();
  velocity.add(gravityDir.multiplyScalar(GRAVITY));

  // Handle movement towards target position
  if (targetPosition) {
    const moveDir = new THREE.Vector3();
    moveDir.subVectors(targetPosition, playerObject.position);
    
    if (moveDir.length() > 2) {
      moveDir.normalize();
      moveDir.multiplyScalar(MOVE_SPEED);
      
      // Update camera target rotation based on movement direction
      const up = playerObject.position.clone().normalize();
      const right = new THREE.Vector3().crossVectors(moveDir, up).normalize();
      const forward = new THREE.Vector3().crossVectors(up, right);
      
      const targetMatrix = new THREE.Matrix4().makeBasis(right, up, forward);
      targetCameraRotation.setFromRotationMatrix(targetMatrix);
      
      // Project movement onto planet surface
      moveDir.applyQuaternion(playerObject.quaternion);
      velocity.add(moveDir);
    } else {
      targetPosition = null;
    }
  }

  // Update position
  playerObject.position.add(velocity);

  // Check ground collision
  const distanceToCenter = playerObject.position.length();
  if (distanceToCenter < PLANET_RADIUS + 5) {
    playerObject.position.normalize().multiplyScalar(PLANET_RADIUS + 5);
    velocity.set(0, 0, 0);
    onGround = true;
  }

  // Apply friction when on ground
  if (onGround) {
    velocity.multiplyScalar(0.8);
  }

  // Orient player to planet surface
  const up = playerObject.position.clone().normalize();
  playerObject.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
}

function updateCamera() {
  // Calculate desired camera position
  const baseOffset = new THREE.Vector3(0, 30, 60);
  
  // Apply rotation offset (now persists without auto-centering)
  const rotatedOffset = baseOffset.clone();
  rotatedOffset.applyAxisAngle(new THREE.Vector3(0, 1, 0), cameraRotationOffset);
  
  // Apply quaternion for planet orientation
  rotatedOffset.applyQuaternion(playerObject.quaternion);
  const targetPosition = playerObject.position.clone().add(rotatedOffset);
  
  // Smoothly interpolate camera position
  camera.position.lerp(targetPosition, CAMERA_FOLLOW_SPEED);
  
  // Make camera look at player
  camera.lookAt(playerObject.position);
  
  // Align camera with planet's up direction
  const up = playerObject.position.clone().normalize();
  camera.up.copy(up);
}

function updateGrass() {
  time += 0.016; // Approximate for 60fps
  
  // Update wind direction and strength
  const windNoise = new SimplexNoise();
  windDirection.x = Math.sin(time * WIND_CHANGE_SPEED);
  windDirection.z = Math.cos(time * WIND_CHANGE_SPEED);
  
  // Add gusting effect
  const gustStrength = Math.sin(time * WIND_GUST_FREQUENCY) * 0.5 + 0.5;
  windStrength = 0.2 + gustStrength * 0.3;
  
  const dummy = new THREE.Object3D();
  const position = new THREE.Vector3();
  const normal = new THREE.Vector3();
  
  // Update each grass blade
  for (let i = 0; i < GRASS_COUNT; i++) {
    // Get original position
    position.set(
      grassMesh.userData.originalPositions[i * 3],
      grassMesh.userData.originalPositions[i * 3 + 1],
      grassMesh.userData.originalPositions[i * 3 + 2]
    );
    
    normal.copy(position).normalize();
    
    // Calculate wind effect
    const windEffect = windDirection.dot(normal) * windStrength;
    const timeOffset = i * 0.0001;
    const swayFactor = Math.sin(time * GRASS_SWAY_SPEED + timeOffset) * windEffect;
    
    // Apply wind displacement
    const windVec = new THREE.Vector3()
      .crossVectors(normal, windDirection)
      .multiplyScalar(swayFactor);
    position.add(windVec);
    
    dummy.position.copy(position);
    dummy.lookAt(position.clone().add(normal));
    
    // Apply original rotation plus wind rotation
    const windRotation = swayFactor * 0.5;
    dummy.rotateOnAxis(normal, grassMesh.userData.originalRotations[i] + windRotation);
    
    // Apply scale with slight wind-based variation
    const scale = grassMesh.userData.heightVariations[i];
    dummy.scale.set(
      scale,
      scale + Math.abs(swayFactor) * 0.1,
      scale
    );
    
    dummy.updateMatrix();
    grassMesh.setMatrixAt(i, dummy.matrix);
  }
  
  grassMesh.instanceMatrix.needsUpdate = true;
}

function animate() {
  requestAnimationFrame(animate);
  updatePlayerPosition();
  updateCamera();
  updateGrass();  
  renderer.render(scene, camera);
}

init();
animate();