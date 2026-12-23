export const TIMESCALE_SCHEMA_SQL = `-- UTIP Production Database Schema (PostgreSQL + TimescaleDB)
CREATE EXTENSION IF NOT EXISTS timescaledb;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL DEFAULT 'trader' CHECK (role IN ('admin','trader','analyst','readonly')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS api_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  venue TEXT NOT NULL,
  encrypted_key BYTEA NOT NULL,
  encrypted_secret BYTEA NOT NULL,
  permissions JSONB NOT NULL DEFAULT '{"read":true,"trade":false,"withdraw":false}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ohlcv_bars (
  time TIMESTAMPTZ NOT NULL,
  symbol TEXT NOT NULL,
  exchange TEXT NOT NULL,
  timeframe TEXT NOT NULL,
  open DOUBLE PRECISION NOT NULL,
  high DOUBLE PRECISION NOT NULL,
  low DOUBLE PRECISION NOT NULL,
  close DOUBLE PRECISION NOT NULL,
  volume DOUBLE PRECISION NOT NULL,
  taker_buy_volume DOUBLE PRECISION DEFAULT 0,
  PRIMARY KEY (time, symbol, exchange, timeframe)
);
SELECT create_hypertable('ohlcv_bars', 'time', if_not_exists => TRUE);

CREATE TABLE IF NOT EXISTS order_flow_prints (
  time TIMESTAMPTZ NOT NULL,
  symbol TEXT NOT NULL,
  exchange TEXT NOT NULL,
  price DOUBLE PRECISION NOT NULL,
  size DOUBLE PRECISION NOT NULL,
  side TEXT NOT NULL CHECK (side IN ('buy','sell'))
);
SELECT create_hypertable('order_flow_prints', 'time', if_not_exists => TRUE);

CREATE TABLE IF NOT EXISTS user_scripts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  engine TEXT NOT NULL CHECK (engine IN ('pine','python','mt5_meta')),
  name TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  source_code TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID REFERENCES users(id),
  action TEXT NOT NULL,
  payload JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

export const DOCKER_COMPOSE_YML = `version: "3.9"
services:
  timescaledb:
    image: timescale/timescaledb:latest-pg16
    environment:
      POSTGRES_DB: utip
      POSTGRES_USER: utip_app
      POSTGRES_PASSWORD: \${POSTGRES_PASSWORD}
    ports: ["5432:5432"]
    volumes: ["pgdata:/var/lib/postgresql/data"]

  redis:
    image: redis:7-alpine
    ports: ["6379:6379"]

  utip-api:
    build: ./backend
    env_file: .env
    depends_on: [timescaledb, redis]
    ports: ["8000:8000"]
    restart: unless-stopped

  python-sandbox:
    build: ./sandbox
    mem_limit: 512m
    cpus: 1.0
    network_mode: none
    read_only: true
    security_opt: ["no-new-privileges:true"]

volumes:
  pgdata:
`;

export const ANDROID_KOTLIN_SPEC = `// UTIP Android Tablet Client (Kotlin + Jetpack Compose + Hardware Canvas)
package com.utip.terminal.ui.charts

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput

data class OhlcvBar(
    val timeSec: Long,
    val open: Double,
    val high: Double,
    val low: Double,
    val close: Double,
    val volume: Double
)

@Composable
fun UtChartCanvas(
    bars: List<OhlcvBar>,
    modifier: Modifier = Modifier
) {
    var scaleX by remember { mutableFloatStateOf(1f) }
    var offsetX by remember { mutableFloatStateOf(0f) }

    Canvas(
        modifier = modifier.pointerInput(Unit) {
            detectTransformGestures { _, pan, zoom, _ ->
                scaleX = (scaleX * zoom).coerceIn(0.4f, 6f)
                offsetX += pan.x
            }
        }
    ) {
        // GPU-accelerated candlestick, Volume Profile, Footprint & SMC renderer
        // Paired with WebSocket MarketDataRepository (Binance / Bybit / Kraken / MT5 Bridge)
    }
}
`;

export const FASTAPI_BACKEND_SPEC = `# UTIP Backend Gateway (Python FastAPI + Async WebSocket + MT5 Bridge)
from fastapi import FastAPI, WebSocket
from pydantic import BaseModel

app = FastAPI(title="UTIP Trading Intelligence API", version="1.0.0")

class StrategyRunRequest(BaseModel):
    symbol: str
    interval: str
    code: str
    timeout_sec: int = 10

@app.get("/health")
async def health():
    return {"status": "ok", "services": ["market_data", "sandbox_worker", "mt5_bridge"]}

@app.post("/v1/python/execute")
async def execute_sandboxed(req: StrategyRunRequest):
    # Dispatches job to isolated Docker sandbox container (no-network, 512MB RAM cap)
    return {"accepted": True, "symbol": req.symbol, "interval": req.interval}

@app.websocket("/ws/market/{symbol}")
async def stream_market(ws: WebSocket, symbol: str):
    await ws.accept()
    # Fan-out Redis Pub/Sub live OHLCV & Level 2 updates to Android tablets
`;

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
