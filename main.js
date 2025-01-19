import * as THREE from 'https://cdn.skypack.dev/three@0.132.2';
import { SimplexNoise } from 'https://cdn.skypack.dev/three@0.132.2/examples/jsm/math/SimplexNoise.js';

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

let cameraRotationOffset = 0; // New variable for camera rotation
const CAMERA_ROTATION_SPEED = 0.05; // Speed of camera rotation
const CAMERA_ROTATION_MAX = Math.PI / 2; // Maximum rotation amount

function createGrass() {
  // Create a single grass blade geometry
  const grassGeometry = new THREE.PlaneGeometry(2, 8);
  grassGeometry.translate(0, 4, 0); // Move pivot to bottom

  // Create grass material with alpha for better blending
  const grassMaterial = new THREE.MeshStandardMaterial({
    color: 0x3a9630,
    side: THREE.DoubleSide,
    alphaTest: 0.5,
    transparent: true
  });

  // Create instanced mesh
  const instancedGrass = new THREE.InstancedMesh(
    grassGeometry,
    grassMaterial,
    GRASS_COUNT
  );

  const noise = new SimplexNoise();
  const dummy = new THREE.Object3D();
  const position = new THREE.Vector3();
  const normal = new THREE.Vector3();
  
  // Position grass blades around the planet
  for (let i = 0; i < GRASS_COUNT; i++) {
    // Generate random position on sphere
    const phi = Math.random() * Math.PI * 2;
    const theta = Math.random() * Math.PI;
    
    position.setFromSphericalCoords(PLANET_RADIUS + 2, theta, phi);
    normal.copy(position).normalize();
    
    // Add some noise to position
    const noiseValue = noise.noise(position.x * 0.001, position.y * 0.001, position.z * 0.001);
    position.add(normal.multiplyScalar(noiseValue * 2));
    
    // Orient grass blade to face outward from planet
    dummy.position.copy(position);
    dummy.lookAt(position.clone().multiplyScalar(2));
    
    // Random rotation around normal
    dummy.rotateOnAxis(normal, Math.random() * Math.PI);
    
    // Random scale variations
    const scale = 0.3 + Math.random() * 0.4;
    dummy.scale.set(scale, scale + Math.random() * 0.2, scale);
    
    // Update instance matrix
    dummy.updateMatrix();
    instancedGrass.setMatrixAt(i, dummy.matrix);
  }

  instancedGrass.instanceMatrix.needsUpdate = true;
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
    // Handle camera rotation for bottom clicks
    if (isLeftSide) {
      cameraRotationOffset = Math.min(cameraRotationOffset + CAMERA_ROTATION_SPEED, CAMERA_ROTATION_MAX);
    } else {
      cameraRotationOffset = Math.max(cameraRotationOffset - CAMERA_ROTATION_SPEED, -CAMERA_ROTATION_MAX);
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
  
  // Apply rotation offset
  const rotatedOffset = baseOffset.clone();
  rotatedOffset.applyAxisAngle(new THREE.Vector3(0, 1, 0), cameraRotationOffset);
  
  // Apply quaternion for planet orientation
  rotatedOffset.applyQuaternion(playerObject.quaternion);
  const targetPosition = playerObject.position.clone().add(rotatedOffset);
  
  // Smoothly interpolate camera position
  camera.position.lerp(targetPosition, CAMERA_FOLLOW_SPEED);
  
  // Make camera look at player
  camera.lookAt(playerObject.position);
  
  // Slowly return rotation to center when not actively rotating
  if (Math.abs(cameraRotationOffset) > 0.01) {
    cameraRotationOffset *= 0.98; // Gradually reduce rotation
  } else {
    cameraRotationOffset = 0;
  }
  
  // Align camera with planet's up direction
  const up = playerObject.position.clone().normalize();
  camera.up.copy(up);
}

function animate() {
  requestAnimationFrame(animate);
  updatePlayerPosition();
  updateCamera();
  renderer.render(scene, camera);
}

init();
animate();