"use strict";

const portraits = [
  {
    ink: "#4b2732",
    shadow: "#81362f",
    paths: [
      ["M95 207 C87 174 39 181 27 214 C18 240 39 262 66 259 C51 249 51 231 64 222 C72 216 83 217 98 232 Z", "#ff7654"],
      ["M34 247 C22 235 23 221 28 212 C34 201 43 195 52 192 C47 200 47 210 54 224 C45 230 43 242 50 251 C43 252 38 250 34 247 Z", "#fff0cb"],
      ["M82 237 C83 201 104 175 144 175 C186 175 205 204 208 239 C178 254 112 255 82 237 Z", "#ec623f"],
      ["M114 217 Q146 202 177 216 L175 245 Q147 253 116 245 Z", "#ffeabd"],
      ["M68 125 C54 95 55 55 66 37 C70 28 78 29 87 34 C105 45 119 63 129 84 Q145 79 162 84 C174 64 188 48 208 38 C217 33 225 34 228 45 C235 69 233 100 223 128 C241 145 244 164 235 179 C225 198 190 211 147 211 C103 211 69 197 59 179 C50 161 53 143 68 125 Z", "#fc7954"],
      ["M75 51 Q100 62 114 87 C102 91 91 97 82 105 C75 86 71 67 75 51 Z", "#ffc2a2", false],
      ["M219 53 Q223 81 212 108 Q197 95 178 88 Q196 65 219 53 Z", "#ffc2a2", false],
      ["M60 161 C83 145 108 151 132 167 Q145 176 158 167 C181 151 212 145 238 163 C235 190 200 208 147 208 C99 208 63 192 60 161 Z", "#fff0ce", false],
      ["M133 152 C134 147 157 146 160 153 C162 157 153 165 147 165 C142 165 131 157 133 152 Z", "#4b2732", false],
      ["M100 205 Q149 224 194 205 L193 217 Q149 236 101 216 Z", "#5d4a86"],
      ["M146 218 L151 227 L162 230 L155 238 L156 249 L146 244 L136 249 L137 238 L129 230 L140 227 Z", "#f5d373"]
    ],
    eyes: [[103, 131], [187, 131]],
    cheeks: [[84, 157], [207, 157]],
    mouth: [147, 176]
  },
  {
    ink: "#22443b",
    shadow: "#3a896c",
    paths: [
      ["M76 233 C60 218 54 217 47 224 C37 237 49 251 74 252 L103 252 C133 263 169 263 197 252 L224 252 C250 251 259 237 251 224 C244 217 232 220 219 233 C206 198 187 178 150 178 C113 178 85 201 76 233 Z", "#479475"],
      ["M101 238 C109 212 125 206 150 206 C175 206 192 213 198 239 C169 255 128 254 101 238 Z", "#d9ef9e", false],
      ["M60 126 C60 95 72 64 100 58 C124 53 137 69 142 85 Q150 83 158 85 C163 66 179 53 202 59 C228 66 239 95 239 127 C253 140 260 157 254 175 C244 203 202 217 149 217 C94 217 54 202 45 176 C38 156 47 138 60 126 Z", "#77c68f"],
      ["M53 169 C80 152 112 162 135 174 Q149 181 164 174 C191 161 223 154 248 170 C240 197 201 214 150 214 C99 214 63 199 53 169 Z", "#d9ef9e", false],
      ["M77 108 C77 87 87 74 102 74 C117 74 126 87 125 110 C125 128 117 138 101 138 C85 138 77 127 77 108 Z", "#fff4cf"],
      ["M175 110 C174 88 183 74 199 74 C214 74 224 89 224 110 C224 128 215 139 199 139 C183 139 176 127 175 110 Z", "#fff4cf"],
      ["M116 218 Q149 230 182 218 L175 231 Q150 240 122 230 Z", "#eb9673"],
      ["M141 224 L161 224 L161 237 Q151 246 141 237 Z", "#f9ce72"]
    ],
    eyes: [[102, 107], [198, 107]],
    cheeks: [[81, 160], [220, 160]],
    mouth: [150, 172]
  }
].map(portrait => ({
  ...portrait,
  paths: portrait.paths.map(([path, fill, stroke]) => [new Path2D(path), fill, stroke !== false])
}));

function ellipse(ctx, x, y, width, height, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, width, height, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawPortrait(ctx, side, width, height, time, hit, pulse, reduced) {
  const { ink, shadow, paths, eyes, cheeks, mouth } = portraits[side];
  const elapsed = time - hit.at;
  const singing = elapsed >= 0 && elapsed < 310;
  const life = singing ? Math.sin(Math.PI * Math.min(1, (elapsed + 28) / 338)) : 0;
  const idle = reduced ? 0 : Math.sin(time * 0.0024 + side) * (pulse > 0 ? 0.4 : 2.7);
  const bounce = reduced ? 0 : life * 14 + pulse * 10;
  const zoom = Math.min(width / 310, height / 290, 1.63);
  ctx.clearRect(0, 0, width, height);
  ctx.save();
  ctx.translate(width / 2, height / 2 + 9);
  ctx.scale(zoom, zoom);
  ellipse(ctx, 0, 121, 93 - bounce, 13 - bounce * 0.28, side ? "#285a4b29" : "#68282625");
  ctx.translate(0, idle - bounce);
  if (!reduced && singing) ctx.rotate((hit.x - 0.5) * 0.24 * life);
  ctx.scale(1 + bounce * 0.003, 1 - bounce * 0.0025);
  ctx.translate(-150, -148);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4.5;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const [path, fill, stroke] of paths) {
    ctx.fillStyle = fill;
    ctx.fill(path);
    if (stroke) ctx.stroke(path);
  }

  const blink = !reduced && !singing && (time + side * 1050) % 4600 < 125;
  for (const [x, y] of eyes) {
    const lean = 8 * (hit.x - 0.5) * life;
    ellipse(ctx, x + lean, y, side ? 9.5 : 7.9, blink ? 2 : 12 - life * 3, ink);
    if (!blink) ellipse(ctx, x + lean - 2, y - 4, 2.8, 3.1, "#fff7df");
  }
  for (const [x, y] of cheeks) {
    ellipse(ctx, x, y, 11 + life * 3, 5, side ? "#e9ab88" : "#ed907f");
    for (let i = -1; i <= 1; i++) ellipse(ctx, x + i * 5, y - 1 + Math.abs(i), 0.95, 1.2, shadow);
  }
  const [mx, my] = mouth;
  if (singing) {
    const opening = 5 + life * (side ? 13 : 10);
    ellipse(ctx, mx, my + 3, 12 - (hit.y - 0.5) * life * 7, opening, ink);
    ellipse(ctx, mx, my + 3 + opening * 0.52, 6.2, opening * 0.24, "#ed937c");
  } else {
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(mx - 12, my - 1);
    ctx.quadraticCurveTo(mx, my + 10, mx + 12, my - 1);
    ctx.stroke();
  }
  ctx.restore();
}
