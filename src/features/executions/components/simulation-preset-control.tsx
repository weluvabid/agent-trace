'use client';

import { Settings2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FieldLabel } from '@/components/ui/field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  simulationPresets,
  type SelectedPreset,
} from '@/features/executions/config/simulation-presets';

interface SimulationPresetControlProps {
  readonly selectedPreset: SelectedPreset;
  readonly disabled: boolean;
  readonly presetsDisabled?: boolean;
  readonly onSelect: (preset: SelectedPreset) => void;
  readonly onOpenSettings: () => void;
}

export function SimulationPresetControl({
  selectedPreset,
  disabled,
  presetsDisabled = false,
  onSelect,
  onOpenSettings,
}: SimulationPresetControlProps) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 flex-1 space-y-1">
        <FieldLabel htmlFor="simulation-preset">Behaviour preset</FieldLabel>
        <Select
          disabled={disabled || presetsDisabled}
          value={selectedPreset}
          onValueChange={(value) => onSelect(value as SelectedPreset)}
        >
          <SelectTrigger id="simulation-preset" className="w-full sm:max-w-xs">
            <SelectValue placeholder="Choose a behaviour preset" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="custom">Custom configuration</SelectItem>
            {simulationPresets.map((preset) => (
              <SelectItem key={preset.id} value={preset.id}>
                {preset.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          {presetsDisabled
            ? 'Behaviour presets apply to local simulation. Groq selects tools through model inference.'
            : selectedPreset === 'custom'
              ? 'Custom parameters. Open settings to review or adjust the execution.'
              : simulationPresets.find((preset) => preset.id === selectedPreset)?.description}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="Simulation settings"
          title="Simulation settings"
          onClick={onOpenSettings}
          disabled={disabled}
        >
          <Settings2 className="size-4" />
        </Button>
      </div>
    </section>
  );
}
