import { RequestContext } from '../../core/auth/request-context';
import type { PluginInstallDetail, PluginVersionRow } from './plugins.types';

// Stub scaffold for TDD RED phase (Plan 37-04, Task 1). Real implementation
// lands in the GREEN commit immediately following the failing-test commit.
class PluginsService {
  async install(_ctx: RequestContext, _pluginId: string, _body: unknown): Promise<PluginInstallDetail> {
    throw new Error('not implemented');
  }

  async upgrade(_ctx: RequestContext, _installId: string, _body: unknown): Promise<PluginInstallDetail> {
    throw new Error('not implemented');
  }

  async uninstall(_ctx: RequestContext, _installId: string): Promise<void> {
    throw new Error('not implemented');
  }

  async listInstalls(_ctx: RequestContext): Promise<PluginInstallDetail[]> {
    throw new Error('not implemented');
  }

  async listAvailable(_ctx: RequestContext): Promise<PluginVersionRow[]> {
    throw new Error('not implemented');
  }

  async listVersions(_ctx: RequestContext, _pluginId: string): Promise<PluginVersionRow[]> {
    throw new Error('not implemented');
  }
}

export const pluginsService = new PluginsService();
