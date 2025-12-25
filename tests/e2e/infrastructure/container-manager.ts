/**
 * Container Manager for E2E Test Infrastructure
 * Handles lifecycle management of test containers with Docker/Podman support
 */

import { spawn, execSync, ChildProcess } from 'child_process';
import { promisify } from 'util';
import { randomBytes } from 'crypto';
import * as fs from 'fs/promises';
import * as path from 'path';

const sleep = promisify(setTimeout);

export interface ContainerConfig {
  name: string;
  image: string;
  ports?: Record<string, number>;
  environment?: Record<string, string>;
  volumes?: Array<{ host: string; container: string; mode?: 'ro' | 'rw' }>;
  command?: string[];
  healthCheck?: {
    endpoint: string;
    interval: number;
    timeout: number;
    retries: number;
  };
  network?: string;
  labels?: Record<string, string>;
}

export interface RunningContainer {
  id: string;
  name: string;
  config: ContainerConfig;
  process?: ChildProcess;
  ports: Record<string, number>;
  startTime: Date;
}

export class ContainerManager {
  private containers: Map<string, RunningContainer> = new Map();
  private runtime: 'docker' | 'podman';
  private cleanupHandlers: Array<() => Promise<void>> = [];
  private networkName: string;

  constructor(runtime?: 'docker' | 'podman') {
    this.runtime = runtime || this.detectRuntime();
    this.networkName = `test-network-${randomBytes(4).toString('hex')}`;
    this.setupCleanupHandlers();
  }

  private detectRuntime(): 'docker' | 'podman' {
    try {
      execSync('docker --version', { stdio: 'ignore' });
      return 'docker';
    } catch {
      try {
        execSync('podman --version', { stdio: 'ignore' });
        return 'podman';
      } catch {
        throw new Error('Neither Docker nor Podman found. Please install a container runtime.');
      }
    }
  }

  private setupCleanupHandlers(): void {
    const cleanup = async () => {
      await this.cleanupAll();
      process.exit(0);
    };

    process.on('SIGINT', cleanup);
    process.on('SIGTERM', cleanup);
    process.on('beforeExit', cleanup);
  }

  async createNetwork(): Promise<void> {
    try {
      execSync(`${this.runtime} network create ${this.networkName}`, { stdio: 'ignore' });
    } catch (error) {
      // Network might already exist
      console.warn(`Network ${this.networkName} might already exist`);
    }
  }

  async startContainer(config: ContainerConfig): Promise<RunningContainer> {
    // Generate unique container name if not provided
    const containerName = config.name || `test-container-${randomBytes(4).toString('hex')}`;
    
    // Check if container already exists
    if (this.containers.has(containerName)) {
      throw new Error(`Container ${containerName} already exists`);
    }

    // Pull image if not present
    await this.pullImage(config.image);

    // Build run command
    const cmd = [this.runtime, 'run', '--rm', '--name', containerName];

    // Add network
    if (config.network || this.networkName) {
      cmd.push('--network', config.network || this.networkName);
    }

    // Add labels
    if (config.labels) {
      Object.entries(config.labels).forEach(([key, value]) => {
        cmd.push('--label', `${key}=${value}`);
      });
    }

    // Add environment variables
    if (config.environment) {
      Object.entries(config.environment).forEach(([key, value]) => {
        cmd.push('-e', `${key}=${value}`);
      });
    }

    // Map ports
    const mappedPorts: Record<string, number> = {};
    if (config.ports) {
      for (const [containerPort, hostPort] of Object.entries(config.ports)) {
        const actualHostPort = hostPort === 0 ? await this.getRandomPort() : hostPort;
        cmd.push('-p', `${actualHostPort}:${containerPort}`);
        mappedPorts[containerPort] = actualHostPort;
      }
    }

    // Add volumes
    if (config.volumes) {
      for (const volume of config.volumes) {
        const mode = volume.mode || 'rw';
        cmd.push('-v', `${volume.host}:${volume.container}:${mode}`);
      });
    }

    // Add image and command
    cmd.push(config.image);
    if (config.command) {
      cmd.push(...config.command);
    }

    // Start container
    console.log(`Starting container: ${cmd.join(' ')}`);
    const process = spawn(cmd[0], cmd.slice(1), {
      stdio: 'pipe',
      detached: false,
    });

    const container: RunningContainer = {
      id: containerName,
      name: containerName,
      config,
      process,
      ports: mappedPorts,
      startTime: new Date(),
    };

    this.containers.set(containerName, container);

    // Setup output logging
    if (process.stdout) {
      process.stdout.on('data', (data) => {
        console.log(`[${containerName}] ${data.toString().trim()}`);
      });
    }

    if (process.stderr) {
      process.stderr.on('data', (data) => {
        console.error(`[${containerName}] ${data.toString().trim()}`);
      });
    }

    // Wait for container to be ready
    if (config.healthCheck) {
      await this.waitForHealthy(container);
    } else {
      // Default wait
      await sleep(2000);
    }

    return container;
  }

  private async pullImage(image: string): Promise<void> {
    try {
      console.log(`Pulling image: ${image}`);
      execSync(`${this.runtime} pull ${image}`, { stdio: 'inherit' });
    } catch (error) {
      console.warn(`Failed to pull image ${image}, it might already exist locally`);
    }
  }

  private async getRandomPort(): Promise<number> {
    // Get a random available port
    const min = 30000;
    const max = 60000;
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  private async waitForHealthy(container: RunningContainer): Promise<void> {
    const { healthCheck } = container.config;
    if (!healthCheck) return;

    const maxAttempts = healthCheck.retries;
    const interval = healthCheck.interval;
    const containerPort = Object.keys(container.config.ports || {})[0];
    const hostPort = container.ports[containerPort];

    if (!hostPort) {
      throw new Error('No port mapping found for health check');
    }

    const healthUrl = healthCheck.endpoint.replace('${PORT}', hostPort.toString());

    console.log(`Waiting for container ${container.name} to be healthy...`);

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const response = await fetch(healthUrl, {
          signal: AbortSignal.timeout(healthCheck.timeout),
        });

        if (response.ok) {
          console.log(`Container ${container.name} is healthy`);
          return;
        }
      } catch (error) {
        console.log(`Health check attempt ${attempt}/${maxAttempts} failed`);
      }

      if (attempt < maxAttempts) {
        await sleep(interval);
      }
    }

    throw new Error(`Container ${container.name} failed health check after ${maxAttempts} attempts`);
  }

  async stopContainer(nameOrId: string): Promise<void> {
    const container = this.containers.get(nameOrId);
    if (!container) {
      console.warn(`Container ${nameOrId} not found`);
      return;
    }

    console.log(`Stopping container ${container.name}...`);

    try {
      // Kill the process
      if (container.process && !container.process.killed) {
        container.process.kill('SIGTERM');
        
        // Wait for graceful shutdown
        await sleep(5000);
        
        // Force kill if still running
        if (!container.process.killed) {
          container.process.kill('SIGKILL');
        }
      }

      // Ensure container is removed
      try {
        execSync(`${this.runtime} rm -f ${container.name}`, { stdio: 'ignore' });
      } catch {
        // Container might already be removed
      }
    } finally {
      this.containers.delete(nameOrId);
    }
  }

  async cleanupAll(): Promise<void> {
    console.log('Cleaning up all containers...');

    // Stop all containers
    const stopPromises = Array.from(this.containers.keys()).map((name) =>
      this.stopContainer(name)
    );
    await Promise.all(stopPromises);

    // Remove network
    try {
      execSync(`${this.runtime} network rm ${this.networkName}`, { stdio: 'ignore' });
    } catch {
      // Network might not exist
    }

    // Run additional cleanup handlers
    for (const handler of this.cleanupHandlers) {
      await handler();
    }
  }

  async execInContainer(nameOrId: string, command: string[]): Promise<string> {
    const container = this.containers.get(nameOrId);
    if (!container) {
      throw new Error(`Container ${nameOrId} not found`);
    }

    const cmd = [this.runtime, 'exec', container.name, ...command];
    const result = execSync(cmd.join(' '), { encoding: 'utf8' });
    return result.trim();
  }

  async getContainerLogs(nameOrId: string, tail?: number): Promise<string> {
    const container = this.containers.get(nameOrId);
    if (!container) {
      throw new Error(`Container ${nameOrId} not found`);
    }

    const cmd = [this.runtime, 'logs'];
    if (tail) {
      cmd.push('--tail', tail.toString());
    }
    cmd.push(container.name);

    const result = execSync(cmd.join(' '), { encoding: 'utf8' });
    return result;
  }

  getContainer(nameOrId: string): RunningContainer | undefined {
    return this.containers.get(nameOrId);
  }

  getAllContainers(): RunningContainer[] {
    return Array.from(this.containers.values());
  }

  addCleanupHandler(handler: () => Promise<void>): void {
    this.cleanupHandlers.push(handler);
  }

  getRuntime(): 'docker' | 'podman' {
    return this.runtime;
  }
}

// Preset container configurations
export const ContainerPresets = {
  libretranslate: (port: number = 0): ContainerConfig => ({
    name: 'libretranslate-test',
    image: 'libretranslate/libretranslate:latest',
    ports: { '5000': port },
    environment: {
      LT_LOAD_ONLY: 'en,es,fr,de',
      LT_DISABLE_WEB_UI: 'true',
      LT_THREADS: '4',
    },
    healthCheck: {
      endpoint: 'http://localhost:${PORT}/languages',
      interval: 2000,
      timeout: 5000,
      retries: 30,
    },
    labels: {
      'test-type': 'e2e',
      'service': 'translation',
    },
  }),

  redis: (port: number = 0): ContainerConfig => ({
    name: 'redis-test',
    image: 'redis:7-alpine',
    ports: { '6379': port },
    healthCheck: {
      endpoint: 'redis://localhost:${PORT}',
      interval: 1000,
      timeout: 3000,
      retries: 10,
    },
    labels: {
      'test-type': 'e2e',
      'service': 'cache',
    },
  }),

  envoy: (configPath: string, adminPort: number = 0, servicePort: number = 0): ContainerConfig => ({
    name: 'envoy-test',
    image: 'envoyproxy/envoy:v1.28-latest',
    ports: {
      '9901': adminPort,
      '10000': servicePort,
    },
    volumes: [
      { host: configPath, container: '/etc/envoy/envoy.yaml', mode: 'ro' },
    ],
    command: ['-c', '/etc/envoy/envoy.yaml', '--log-level', 'info'],
    healthCheck: {
      endpoint: 'http://localhost:${PORT}/ready',
      interval: 1000,
      timeout: 3000,
      retries: 20,
    },
    labels: {
      'test-type': 'e2e',
      'service': 'proxy',
    },
  }),
};

// Singleton instance for test suite
let globalManager: ContainerManager | null = null;

export function getGlobalContainerManager(): ContainerManager {
  if (!globalManager) {
    globalManager = new ContainerManager();
  }
  return globalManager;
}

export async function cleanupGlobalContainers(): Promise<void> {
  if (globalManager) {
    await globalManager.cleanupAll();
    globalManager = null;
  }
}