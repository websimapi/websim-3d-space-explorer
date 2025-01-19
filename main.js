import * as THREE from 'https://cdn.skypack.dev/three@0.132.2';

let camera, scene, renderer;
let planet;
let velocity = new THREE.Vector3();
let playerObject;
const GRAVITY = 0.02;
const JUMP_FORCE = 0.5;
const MOVE_SPEED = 0.2;
const PLANET_RADIUS = 100;
let onGround = false;
const keysPressed = {};
let targetCameraRotation = new THREE.Quaternion();
const CAMERA_FOLLOW_SPEED = 0.05;

init();
animate();

function init() {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
  
  renderer = new THREE.WebGLRenderer();
  renderer.setSize(window.innerWidth, window.innerHeight);
  document.body.appendChild(renderer.domElement);

  // Add lights
  const ambientLight = new THREE.AmbientLight(0x404040);
  scene.add(ambientLight);
  const directionalLight = new THREE.DirectionalLight(0xffffff, 1);
  directionalLight.position.set(1, 1, 1);
  scene.add(directionalLight);

  // Create planet
  const planetGeometry = new THREE.SphereGeometry(PLANET_RADIUS, 64, 64);
  const planetMaterial = new THREE.MeshStandardMaterial({
    color: 0x55aa55,
    roughness: 0.8,
    metalness: 0.2,
    wireframe: false
  });
  planet = new THREE.Mesh(planetGeometry, planetMaterial);
  scene.add(planet);

  // Create player object
  playerObject = new THREE.Object3D();
  playerObject.position.y = PLANET_RADIUS + 2;
  scene.add(playerObject);

  // Set up camera
  camera.position.set(0, 10, 20);
  camera.lookAt(playerObject.position);

  // Event listeners
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);
  window.addEventListener('resize', onWindowResize, false);
}

function onKeyDown(event) {
  keysPressed[event.code] = true;
}

function onKeyUp(event) {
  keysPressed[event.code] = false;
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

  // Handle movement
  const moveDir = new THREE.Vector3();
  
  if (keysPressed['KeyW']) moveDir.z -= 1;
  if (keysPressed['KeyS']) moveDir.z += 1;
  if (keysPressed['KeyA']) moveDir.x -= 1;
  if (keysPressed['KeyD']) moveDir.x += 1;

  if (moveDir.length() > 0) {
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
  }

  // Apply jump
  if (keysPressed['Space'] && onGround) {
    const jumpDir = playerObject.position.clone().normalize();
    velocity.add(jumpDir.multiplyScalar(JUMP_FORCE));
    onGround = false;
  }

  // Update position
  playerObject.position.add(velocity);

  // Check ground collision
  const distanceToCenter = playerObject.position.length();
  if (distanceToCenter < PLANET_RADIUS + 2) {
    playerObject.position.normalize().multiplyScalar(PLANET_RADIUS + 2);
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
  const offset = new THREE.Vector3(0, 10, 20);
  offset.applyQuaternion(playerObject.quaternion);
  const targetPosition = playerObject.position.clone().add(offset);
  
  // Smoothly interpolate camera position
  camera.position.lerp(targetPosition, CAMERA_FOLLOW_SPEED);
  
  // Make camera look at player
  camera.lookAt(playerObject.position);
  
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