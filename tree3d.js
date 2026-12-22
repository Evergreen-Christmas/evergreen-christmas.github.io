(function () {
  "use strict";

  var THREE = window.THREE;
  if (!THREE) return;

  var THEMES = {
    forest: { foliage: [0x123a25, 0x1d5835, 0x347749], baubles: [0xe2c577, 0xa64e43, 0xd9dfca], lights: 0xffd984, star: 0xe8c86f, branch: 0x493a2b },
    berry: { foliage: [0x45132a, 0x6a1d37, 0x982e4b], baubles: [0xf2bd72, 0xe66a85, 0xf3e3d1], lights: 0xffb5a2, star: 0xf5cc75, branch: 0x39242a },
    snow: { foliage: [0x426b78, 0x79a8ad, 0xb1cfca], baubles: [0xf0f4e9, 0x79d0df, 0xe3bd72], lights: 0xb9f1ff, star: 0xe8f5ed, branch: 0x45535a },
    midnight: { foliage: [0x10244b, 0x193767, 0x2c5790], baubles: [0x8ee7f2, 0x9c8bfa, 0xf0d17b], lights: 0x87f0eb, star: 0x9be8f2, branch: 0x24283d },
    candy: { foliage: [0x105235, 0x187748, 0x2b9c5e], baubles: [0xef4e50, 0xfff0d7, 0xf1c66c], lights: 0xffe6c1, star: 0xf4d178, branch: 0x49382b }
  };
  var WRAPS = {
    cranberry: 0x9c504a,
    pine: 0x4c7353,
    gold: 0xb49353,
    blue: 0x4d6e82,
    silver: 0x929eaa
  };
  var DEFAULT_TREE_DECORATIONS = { lights: true, garland: false, baubles: true, candyCanes: false, snowflakes: false };
  var DEFAULT_GIFT_DECORATIONS = { ribbon: true, bow: true, tag: false, sparkles: false, snowflake: false };

  function create(stage, initialTheme) {
    var host = document.getElementById("tree-3d");
    var renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setClearColor(0x000000, 0);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.82;
    host.appendChild(renderer.domElement);
    renderer.domElement.tabIndex = 0;
    renderer.domElement.setAttribute("aria-label", "Drag to rotate the Christmas tree. Use the arrow keys to explore.");

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);
    var cameraDistance = 9.3;
    var cameraElevation = 0.055;
    var lookTarget = new THREE.Vector3(0, 2.45, 0);
    var treeRoot = new THREE.Group();
    var decorations = new THREE.Group();
    var lightGroup = new THREE.Group();
    var baubleGroup = new THREE.Group();
    var garlandGroup = new THREE.Group();
    var candyCaneGroup = new THREE.Group();
    var snowflakeGroup = new THREE.Group();
    var giftGroup = new THREE.Group();
    decorations.add(lightGroup, baubleGroup, garlandGroup, candyCaneGroup, snowflakeGroup);
    treeRoot.add(decorations);
    scene.add(treeRoot);
    scene.add(giftGroup);

    scene.add(new THREE.HemisphereLight(0xfff1d7, 0x18251e, 0.32));
    var keyLight = new THREE.DirectionalLight(0xffe6bd, 0.72);
    keyLight.position.set(-4, 7, 6);
    scene.add(keyLight);
    var rimLight = new THREE.DirectionalLight(0xb9dcca, 0.18);
    rimLight.position.set(4, 4, -5);
    scene.add(rimLight);
    var starLight = new THREE.PointLight(0xe8c86f, 0.72, 4);
    starLight.position.set(0, 5.2, 0);
    scene.add(starLight);

    var foliageMaterials = [
      new THREE.MeshStandardMaterial({ color: 0x173b29, roughness: 0.86, metalness: 0.01 }),
      new THREE.MeshStandardMaterial({ color: 0x205336, roughness: 0.82, metalness: 0.01 }),
      new THREE.MeshStandardMaterial({ color: 0x2a6240, roughness: 0.8, metalness: 0.01 })
    ];
    var branchMaterial = new THREE.MeshStandardMaterial({ color: 0x493a2b, roughness: 0.95 });
    var ornamentMaterials = [
      new THREE.MeshStandardMaterial({ color: 0xe2c577, metalness: 0.62, roughness: 0.23 }),
      new THREE.MeshStandardMaterial({ color: 0xa64e43, metalness: 0.38, roughness: 0.25 }),
      new THREE.MeshStandardMaterial({ color: 0xd9dfca, metalness: 0.42, roughness: 0.24 })
    ];
    var bulbMaterial = new THREE.MeshBasicMaterial({ color: 0xffd984 });
    var garlandMaterial = new THREE.MeshStandardMaterial({ color: 0xe2c577, roughness: 0.38, metalness: 0.24 });
    var candyCaneMaterial = new THREE.MeshStandardMaterial({ color: 0xf3e7d3, roughness: 0.32 });
    var candyStripeMaterial = new THREE.MeshStandardMaterial({ color: 0xa64e43, roughness: 0.34 });
    var snowflakeMaterial = new THREE.MeshStandardMaterial({ color: 0xd9dfca, metalness: 0.18, roughness: 0.42 });
    var starMaterial = new THREE.MeshStandardMaterial({
      color: 0xe8c86f,
      emissive: 0x9d6c1a,
      emissiveIntensity: 0.42,
      metalness: 0.63,
      roughness: 0.22,
      side: THREE.DoubleSide
    });
    var giftMaterials = {};
    var trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x62452f, roughness: 0.96 });
    var goldMaterial = new THREE.MeshStandardMaterial({ color: 0xdac27f, metalness: 0.55, roughness: 0.3 });
    var branchMesh;
    var twigMeshes = [];
    var baubleMeshes = [];
    var lightMesh;
    var dragging = false;
    var lastPointer = { x: 0, y: 0 };
    var frameId;
    var observer;

    buildTree(initialTheme || "forest");
    updateCamera();
    resize();

    function buildTree(themeName) {
      var theme = THEMES[themeName] || THEMES.forest;
      var trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.16, 1.12, 8), trunkMaterial);
      trunk.position.y = 0.53;
      treeRoot.add(trunk);

      var branchGeometry = new THREE.CylinderGeometry(0.009, 0.036, 1, 5);
      branchMesh = new THREE.InstancedMesh(branchGeometry, branchMaterial, 280);
      branchMesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      treeRoot.add(branchMesh);

      var needleGeometry = new THREE.ConeGeometry(0.095, 0.56, 5, 1);
      twigMeshes = foliageMaterials.map(function (material) {
        var mesh = new THREE.InstancedMesh(needleGeometry, material, 1500);
        mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
        treeRoot.add(mesh);
        return mesh;
      });

      var dummy = new THREE.Object3D();
      var up = new THREE.Vector3(0, 1, 0);
      var radial = new THREE.Vector3();
      var tangent = new THREE.Vector3();
      var direction = new THREE.Vector3();
      var branchIndex = 0;
      var twigCounts = [0, 0, 0];
      var tiers = 14;
      for (var tier = 0; tier < tiers; tier += 1) {
        var fraction = tier / (tiers - 1);
        var y = 0.72 + fraction * 4.12;
        var spread = 1.67 * Math.pow(1 - fraction, 0.86) + 0.06;
        var branchesInTier = Math.round(10 + spread * 7);
        var phase = tier * 0.49;

        for (var branch = 0; branch < branchesInTier; branch += 1) {
          var angle = phase + (branch / branchesInTier) * Math.PI * 2;
          radial.set(Math.sin(angle), 0, Math.cos(angle));
          tangent.set(Math.cos(angle), 0, -Math.sin(angle));
          var reach = spread * (0.8 + ((branch * 7 + tier * 3) % 5) * 0.045);
          var slope = 0.18 + fraction * 0.06;
          var start = new THREE.Vector3(0, y, 0);
          var end = new THREE.Vector3(radial.x * reach, y - reach * slope, radial.z * reach);
          var branchDirection = end.clone().sub(start);
          dummy.position.copy(start).add(end).multiplyScalar(0.5);
          dummy.quaternion.setFromUnitVectors(up, branchDirection.clone().normalize());
          dummy.scale.set(1, branchDirection.length(), 1);
          dummy.updateMatrix();
          branchMesh.setMatrixAt(branchIndex, dummy.matrix);
          branchIndex += 1;

          var nodes = 4;
          for (var node = 0; node < nodes; node += 1) {
            var along = 0.24 + (node / (nodes - 1)) * 0.76;
            var nodeRadius = reach * along;
            var nodePosition = new THREE.Vector3(
              radial.x * nodeRadius,
              y - nodeRadius * slope,
              radial.z * nodeRadius
            );
            var sprays = 3 + (node === nodes - 1 ? 1 : 0);
            for (var spray = 0; spray < sprays; spray += 1) {
              var side = (spray - (sprays - 1) / 2) * 0.23;
              direction.copy(radial).multiplyScalar(0.72 + (spray % 2) * 0.11);
              direction.addScaledVector(tangent, side);
              direction.y = 0.48 - fraction * 0.13 + (spray % 2) * 0.12;
              direction.normalize();
              var materialIndex = (branch + node + spray + tier) % 3;
              var mesh = twigMeshes[materialIndex];
              var twigIndex = twigCounts[materialIndex];
              if (twigIndex >= mesh.instanceMatrix.count) continue;

              var twigLength = (0.9 - fraction * 0.28) * (0.88 + ((branch + spray) % 4) * 0.045);
              dummy.position.copy(nodePosition).addScaledVector(tangent, side * 0.42);
              dummy.position.y += (spray % 2 ? 0.035 : -0.015);
              dummy.quaternion.setFromUnitVectors(up, direction);
              dummy.scale.set(0.72, twigLength, 0.72);
              dummy.updateMatrix();
              mesh.setMatrixAt(twigIndex, dummy.matrix);
              twigCounts[materialIndex] += 1;
            }
          }
        }
      }

      branchMesh.count = branchIndex;
      branchMesh.instanceMatrix.needsUpdate = true;
      twigMeshes.forEach(function (mesh, index) {
        mesh.count = twigCounts[index];
        mesh.instanceMatrix.needsUpdate = true;
        mesh.material.color.setHex(theme.foliage[index]);
      });

      var groundShadow = new THREE.Mesh(
        new THREE.CircleGeometry(1.7, 48),
        new THREE.MeshBasicMaterial({ color: 0x07110c, transparent: true, opacity: 0.3, depthWrite: false })
      );
      groundShadow.rotation.x = -Math.PI / 2;
      groundShadow.position.y = 0.015;
      treeRoot.add(groundShadow);

      var star = createStar();
      star.position.set(0, 5.02, 0.02);
      treeRoot.add(star);
      starLight.position.y = 5.05;

      createOrnaments(theme);
      createRibbonGarland();
      createCandyCanes();
      createSnowflakes();
      setDecorations(DEFAULT_TREE_DECORATIONS);
    }

    function createStar() {
      var shape = new THREE.Shape();
      for (var point = 0; point < 10; point += 1) {
        var angle = point * Math.PI / 5 - Math.PI / 2;
        var radius = point % 2 === 0 ? 0.23 : 0.105;
        var x = Math.cos(angle) * radius;
        var y = Math.sin(angle) * radius;
        if (point === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
      }
      shape.closePath();
      var geometry = new THREE.ExtrudeGeometry(shape, {
        depth: 0.075,
        bevelEnabled: true,
        bevelSegments: 2,
        steps: 1,
        bevelSize: 0.018,
        bevelThickness: 0.018
      });
      var star = new THREE.Mesh(geometry, starMaterial);
      star.rotation.z = Math.PI;
      return star;
    }

    function createOrnaments(theme) {
      var sphereGeometry = new THREE.SphereGeometry(0.064, 12, 10);
      baubleMeshes = ornamentMaterials.map(function (material) {
        var mesh = new THREE.InstancedMesh(sphereGeometry, material, 14);
        mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
        baubleGroup.add(mesh);
        return mesh;
      });

      var dummy = new THREE.Object3D();
      var counts = [0, 0, 0];
      for (var index = 0; index < 36; index += 1) {
        var fraction = 0.16 + (index / 35) * 0.73;
        var y = 0.8 + fraction * 4.05;
        var radius = 1.67 * Math.pow(1 - fraction, 0.86) + 0.06;
        var angle = index * 2.399963 + 0.35;
        var position = new THREE.Vector3(Math.sin(angle) * radius * 0.82, y, Math.cos(angle) * radius * 0.82);
        var kind = index % 3;
        dummy.position.copy(position);
        dummy.scale.setScalar(0.78 + (index % 4) * 0.1);
        dummy.rotation.set(0, angle, 0);
        dummy.updateMatrix();
        baubleMeshes[kind].setMatrixAt(counts[kind], dummy.matrix);
        counts[kind] += 1;
      }
      baubleMeshes.forEach(function (mesh, index) {
        mesh.count = counts[index];
        mesh.instanceMatrix.needsUpdate = true;
        mesh.material.color.setHex(theme.baubles[index]);
      });

      var lightGeometry = new THREE.SphereGeometry(0.025, 8, 7);
      lightMesh = new THREE.InstancedMesh(lightGeometry, bulbMaterial, 46);
      lightMesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      var lightCount = 0;
      for (var lightIndex = 0; lightIndex < 46; lightIndex += 1) {
        var lightFraction = lightIndex / 45;
        var lightY = 0.62 + lightFraction * 4.22;
        var lightRadius = (1.67 * Math.pow(1 - lightFraction, 0.86) + 0.06) * 0.95;
        var lightAngle = lightIndex * 0.61;
        dummy.position.set(Math.sin(lightAngle) * lightRadius, lightY, Math.cos(lightAngle) * lightRadius);
        dummy.scale.setScalar(0.8 + (lightIndex % 3) * 0.15);
        dummy.updateMatrix();
        lightMesh.setMatrixAt(lightCount, dummy.matrix);
        lightCount += 1;
      }
      lightMesh.count = lightCount;
      lightMesh.instanceMatrix.needsUpdate = true;
      lightGroup.add(lightMesh);
    }

    function createRibbonGarland() {
      var points = [];
      var turns = 3.25;
      var steps = 150;
      for (var index = 0; index <= steps; index += 1) {
        var fraction = index / steps;
        var radius = (1.67 * Math.pow(1 - fraction, 0.86) + 0.06) * 0.92;
        var angle = fraction * Math.PI * 2 * turns;
        points.push(new THREE.Vector3(Math.sin(angle) * radius, 0.72 + fraction * 4.12, Math.cos(angle) * radius));
      }
      var curve = new THREE.CatmullRomCurve3(points);
      var ribbon = new THREE.Mesh(new THREE.TubeGeometry(curve, 240, 0.035, 8, false), garlandMaterial);
      garlandGroup.add(ribbon);
    }

    function createCandyCanes() {
      var points = [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0.16, 0),
        new THREE.Vector3(0, 0.34, 0),
        new THREE.Vector3(0.01, 0.44, 0),
        new THREE.Vector3(0.07, 0.51, 0),
        new THREE.Vector3(0.17, 0.51, 0),
        new THREE.Vector3(0.23, 0.44, 0),
        new THREE.Vector3(0.23, 0.33, 0)
      ];
      var caneCurve = new THREE.CatmullRomCurve3(points);
      var caneGeometry = new THREE.TubeGeometry(caneCurve, 36, 0.038, 8, false);
      var stripeGeometry = new THREE.TorusGeometry(0.032, 0.01, 6, 12);
      var positions = [1.12, 1.75, 2.45, 3.18, 3.82];

      positions.forEach(function (y, index) {
        var fraction = (y - 0.72) / 4.12;
        var radius = (1.67 * Math.pow(1 - fraction, 0.86) + 0.06) * 0.8;
        var angle = index * 2.12 + 0.5;
        var cane = new THREE.Group();
        cane.position.set(Math.sin(angle) * radius, y, Math.cos(angle) * radius);
        cane.rotation.y = -angle;
        cane.scale.setScalar(0.72);
        cane.add(new THREE.Mesh(caneGeometry, candyCaneMaterial));
        [0.09, 0.2, 0.31].forEach(function (stripeY) {
          var stripe = new THREE.Mesh(stripeGeometry, candyStripeMaterial);
          stripe.rotation.x = Math.PI / 2;
          stripe.position.set(0, stripeY, 0);
          cane.add(stripe);
        });
        candyCaneGroup.add(cane);
      });
    }

    function makeSnowflake(size) {
      var snowflake = new THREE.Group();
      var armGeometry = new THREE.CylinderGeometry(0.007, 0.007, size, 5);
      for (var arm = 0; arm < 3; arm += 1) {
        var spoke = new THREE.Mesh(armGeometry, snowflakeMaterial);
        spoke.rotation.z = arm * Math.PI / 3;
        snowflake.add(spoke);
      }
      return snowflake;
    }

    function createSnowflakes() {
      var positions = [1.35, 2.1, 2.8, 3.55, 4.18, 2.45];
      positions.forEach(function (y, index) {
        var fraction = (y - 0.72) / 4.12;
        var radius = (1.67 * Math.pow(1 - fraction, 0.86) + 0.06) * 0.84;
        var angle = index * 2.25 + 1.2;
        var flake = makeSnowflake(0.22);
        flake.position.set(Math.sin(angle) * radius, y, Math.cos(angle) * radius);
        flake.rotation.y = -angle;
        flake.scale.setScalar(0.75 + (index % 3) * 0.12);
        snowflakeGroup.add(flake);
      });
    }

    function setDecorations(options) {
      var next = {};
      Object.keys(DEFAULT_TREE_DECORATIONS).forEach(function (name) {
        next[name] = options && typeof options[name] === "boolean" ? options[name] : DEFAULT_TREE_DECORATIONS[name];
      });
      lightGroup.visible = next.lights;
      garlandGroup.visible = next.garland;
      baubleGroup.visible = next.baubles;
      candyCaneGroup.visible = next.candyCanes;
      snowflakeGroup.visible = next.snowflakes;
    }

    function setTheme(themeName) {
      var theme = THEMES[themeName] || THEMES.forest;
      foliageMaterials.forEach(function (material, index) {
        material.color.setHex(theme.foliage[index]);
      });
      ornamentMaterials.forEach(function (material, index) {
        material.color.setHex(theme.baubles[index]);
      });
      branchMaterial.color.setHex(theme.branch);
      bulbMaterial.color.setHex(theme.lights);
      starMaterial.color.setHex(theme.star);
      starMaterial.emissive.setHex(theme.star);
      starLight.color.setHex(theme.star);
      garlandMaterial.color.setHex(theme.star);
      candyStripeMaterial.color.setHex(theme.baubles[1]);
      snowflakeMaterial.color.setHex(theme.baubles[2]);
    }

    function setGifts(gifts) {
      while (giftGroup.children.length) giftGroup.remove(giftGroup.children[0]);
      var items = Array.isArray(gifts) ? gifts.slice(0, 8) : [];
      cameraDistance = items.length ? 10.5 : 9.3;
      updateCamera();
      var boxGeometry = new THREE.BoxGeometry(0.58, 0.42, 0.5);
      var bandGeometry = new THREE.BoxGeometry(0.065, 0.43, 0.505);
      var bowGeometry = new THREE.TorusGeometry(0.07, 0.015, 6, 12);
      var shadowGeometry = new THREE.CircleGeometry(0.4, 20);
      var shadowMaterial = new THREE.MeshBasicMaterial({ color: 0x09120d, transparent: true, opacity: 0.42, depthWrite: false });

      items.forEach(function (gift, index) {
        var options = gift.decorations && typeof gift.decorations === "object" ? gift.decorations : DEFAULT_GIFT_DECORATIONS;
        var wrap = WRAPS[gift.wrap] ? gift.wrap : "cranberry";
        if (!giftMaterials[wrap]) {
          giftMaterials[wrap] = new THREE.MeshStandardMaterial({ color: WRAPS[wrap], roughness: 0.48, metalness: 0.04 });
        }
        var row = Math.floor(index / 4);
        var rowCount = Math.min(items.length - row * 4, 4);
        var column = index % 4;
        var x = 0.75 + (column - (rowCount - 1) / 2) * 0.68;
        var z = 1.25 + row * 0.52;
        var shadow = new THREE.Mesh(shadowGeometry, shadowMaterial);
        shadow.rotation.x = -Math.PI / 2;
        shadow.position.set(x, 0.012, z);
        giftGroup.add(shadow);
        var box = new THREE.Group();
        box.position.set(x, 0.27, z);
        box.scale.setScalar(1.3);

        var body = new THREE.Mesh(boxGeometry, giftMaterials[wrap]);
        box.add(body);
        if (options.ribbon !== false) {
          var ribbon = new THREE.Mesh(bandGeometry, goldMaterial);
          var crossRibbon = new THREE.Mesh(bandGeometry, goldMaterial);
          crossRibbon.rotation.y = Math.PI / 2;
          box.add(ribbon, crossRibbon);
        }
        if (options.bow !== false) {
          var bowLeft = new THREE.Mesh(bowGeometry, goldMaterial);
          var bowRight = new THREE.Mesh(bowGeometry, goldMaterial);
          bowLeft.position.set(-0.05, 0.25, 0);
          bowRight.position.set(0.05, 0.25, 0);
          bowLeft.rotation.z = 0.65;
          bowRight.rotation.z = -0.65;
          box.add(bowLeft, bowRight);
        }
        if (options.tag) {
          var tag = new THREE.Mesh(
            new THREE.BoxGeometry(0.12, 0.1, 0.014),
            new THREE.MeshStandardMaterial({ color: 0xe8dec4, roughness: 0.78 })
          );
          tag.scale.set(1.2, 1.2, 1);
          tag.position.set(0.25, 0.06, 0.255);
          tag.rotation.z = -0.24;
          box.add(tag);
        }
        if (options.sparkles) {
          var sparkleGeometry = new THREE.SphereGeometry(0.018, 8, 6);
          [[-0.15, 0.1], [0.03, 0.12], [-0.06, -0.08], [0.16, -0.1]].forEach(function (point) {
            var sparkle = new THREE.Mesh(sparkleGeometry, goldMaterial);
            sparkle.position.set(point[0], point[1], 0.255);
            box.add(sparkle);
          });
        }
        if (options.snowflake) {
          var snowflake = makeSnowflake(0.12);
          snowflake.position.set(0, 0.01, 0.255);
          snowflake.scale.setScalar(0.9);
          box.add(snowflake);
        }
        giftGroup.add(box);
      });
    }

    function updateCamera() {
      camera.position.set(
        0,
        lookTarget.y + Math.sin(cameraElevation) * cameraDistance,
        Math.cos(cameraElevation) * cameraDistance
      );
      camera.lookAt(lookTarget);
    }

    function resize() {
      var width = Math.max(host.clientWidth, 1);
      var height = Math.max(host.clientHeight, 1);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    }

    function animate() {
      frameId = window.requestAnimationFrame(animate);
      if (!dragging) {
        treeRoot.rotation.y += 0.0014;
      }
      renderer.render(scene, camera);
    }

    function onPointerDown(event) {
      if (event.button !== undefined && event.button !== 0) return;
      dragging = true;
      lastPointer.x = event.clientX;
      lastPointer.y = event.clientY;
      renderer.domElement.setPointerCapture(event.pointerId);
    }

    function onPointerMove(event) {
      if (!dragging) return;
      var deltaX = event.clientX - lastPointer.x;
      var deltaY = event.clientY - lastPointer.y;
      lastPointer.x = event.clientX;
      lastPointer.y = event.clientY;
      treeRoot.rotation.y += deltaX * 0.009;
      cameraElevation = THREE.MathUtils.clamp(cameraElevation + deltaY * 0.004, -0.18, 0.34);
      updateCamera();
    }

    function onPointerUp() {
      dragging = false;
    }

    function onKeyDown(event) {
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        treeRoot.rotation.y += event.key === "ArrowLeft" ? -0.22 : 0.22;
      } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        event.preventDefault();
        cameraElevation = THREE.MathUtils.clamp(cameraElevation + (event.key === "ArrowUp" ? 0.05 : -0.05), -0.18, 0.34);
        updateCamera();
      }
    }

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("pointercancel", onPointerUp);
    renderer.domElement.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", resize);
    if (window.ResizeObserver) {
      observer = new ResizeObserver(resize);
      observer.observe(host);
    }
    stage.classList.add("webgl-ready");
    animate();

    return {
      setTheme: setTheme,
      setDecorations: setDecorations,
      setGifts: setGifts,
      reset: function () {
        treeRoot.rotation.set(0, 0, 0);
        cameraElevation = 0.055;
        updateCamera();
      },
      dispose: function () {
        window.cancelAnimationFrame(frameId);
        window.removeEventListener("resize", resize);
        if (observer) observer.disconnect();
        renderer.dispose();
      }
    };
  }

  window.EvergreenTree3D = { create: create };
}());
