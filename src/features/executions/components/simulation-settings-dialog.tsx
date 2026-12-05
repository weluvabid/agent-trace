'use client';

import type { Dispatch, SetStateAction } from 'react';
import { Info, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { agentScenarios, type ScenarioId } from '@/features/executions/config/scenarios';
import { Input } from '@/components/ui/input';
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field';
import { Slider } from '@/components/ui/slider';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { ExecutionProvider } from '@/domain/model';
import {
  simulationPresets,
  type SelectedPreset,
  type SimulationDraft,
} from '@/features/executions/config/simulation-presets';

interface SimulationSettingsDialogProps {
  readonly open: boolean;
  readonly provider: ExecutionProvider;
  readonly draft: SimulationDraft;
  readonly onOpenChange: (open: boolean) => void;
  readonly onDraftChange: Dispatch<SetStateAction<SimulationDraft>>;
  readonly selectedPreset: SelectedPreset;
  readonly onScenarioChange: (scenario: ScenarioId) => void;
  readonly onPresetSelect: (preset: SelectedPreset) => void;
  readonly onApply: () => void;
}

export function SimulationSettingsDialog({
  open,
  provider,
  draft,
  onOpenChange,
  onDraftChange,
  selectedPreset,
  onScenarioChange,
  onPresetSelect,
  onApply,
}: SimulationSettingsDialogProps) {
  const setDraft = onDraftChange;
  const selectedScenario = agentScenarios.find((scenario) => scenario.id === draft.scenarioId);
  const isLocalSimulation = provider === 'local_simulation';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92dvh] max-w-2xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 border-b px-6 py-5 sm:px-7">
          <DialogTitle>
            {isLocalSimulation ? 'New local agent task' : 'New Groq agent task'}
          </DialogTitle>
          <DialogDescription>
            {isLocalSimulation
              ? 'Choose a scenario and configure a reproducible local simulation.'
              : 'Choose a predefined scenario. Groq selects the available tools and the runtime executes local fixtures.'}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            onApply();
          }}
        >
          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain p-5 sm:p-6">
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="agent-scenario">Scenario</FieldLabel>
                <Select
                  value={draft.scenarioId}
                  onValueChange={(value) => onScenarioChange(value as ScenarioId)}
                >
                  <SelectTrigger id="agent-scenario">
                    <SelectValue placeholder="Choose a scenario" />
                  </SelectTrigger>
                  <SelectContent>
                    {agentScenarios
                      .filter((scenario) => scenario.providers.includes(provider))
                      .map((scenario) => (
                        <SelectItem key={scenario.id} value={scenario.id}>
                          {scenario.title}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </Field>
              {selectedScenario ? (
                <Field>
                  <FieldLabel htmlFor="scenario-prompt">Scenario prompt</FieldLabel>
                  <Textarea
                    id="scenario-prompt"
                    value={selectedScenario.prompt}
                    readOnly
                    disabled
                    rows={4}
                    className="min-h-24 resize-y font-mono text-xs leading-5 disabled:opacity-100 disabled:text-muted-foreground"
                  />
                  <FieldDescription>
                    This prompt is sent as provided when the scenario runs.
                  </FieldDescription>
                </Field>
              ) : null}
              {selectedScenario ? (
                <Alert>
                  <Info />
                  <AlertTitle>{selectedScenario.title}</AlertTitle>
                  <AlertDescription>
                    <p>{selectedScenario.description}</p>
                    <p className="mt-2">
                      Capabilities: {selectedScenario.capabilities.join(' · ')}
                    </p>
                  </AlertDescription>
                </Alert>
              ) : null}
              {isLocalSimulation ? (
                <>
                  <Field className="max-w-sm">
                    <FieldLabel htmlFor="simulation-preset">Behaviour preset</FieldLabel>
                    <Select
                      value={selectedPreset}
                      onValueChange={(value) => onPresetSelect(value as SelectedPreset)}
                    >
                      <SelectTrigger id="simulation-preset">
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
                    <FieldDescription>
                      {selectedPreset === 'custom'
                        ? 'Adjust execution parameters below.'
                        : simulationPresets.find((preset) => preset.id === selectedPreset)
                            ?.description}
                    </FieldDescription>
                  </Field>
                  <FieldSet>
                    <FieldLegend>Execution parameters</FieldLegend>
                    <FieldGroup className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
                      <Field>
                        <div className="flex justify-between gap-3">
                          <FieldLabel htmlFor="execution-count">Executions</FieldLabel>
                          <output className="font-mono text-xs tabular-nums">
                            {draft.executionCount}
                          </output>
                        </div>
                        <Slider
                          id="execution-count"
                          aria-label="Executions"
                          min={1}
                          max={100}
                          step={1}
                          value={[draft.executionCount]}
                          onValueChange={([value]) =>
                            setDraft((current) => ({
                              ...current,
                              executionCount: value ?? current.executionCount,
                            }))
                          }
                        />
                      </Field>
                      <Field>
                        <div className="flex justify-between gap-3">
                          <FieldLabel htmlFor="tool-failure-probability">
                            Tool failure probability
                          </FieldLabel>
                          <output className="font-mono text-xs tabular-nums">
                            {draft.failureProbability}%
                          </output>
                        </div>
                        <Slider
                          id="tool-failure-probability"
                          aria-label="Tool failure probability"
                          min={0}
                          max={50}
                          step={1}
                          value={[draft.failureProbability]}
                          onValueChange={([value]) =>
                            setDraft((current) => ({
                              ...current,
                              failureProbability: value ?? current.failureProbability,
                            }))
                          }
                        />
                      </Field>
                      <Field>
                        <div className="flex justify-between gap-3">
                          <FieldLabel htmlFor="approval-probability">
                            Approval probability
                          </FieldLabel>
                          <output className="font-mono text-xs tabular-nums">
                            {draft.approvalProbability}%
                          </output>
                        </div>
                        <Slider
                          id="approval-probability"
                          aria-label="Approval probability"
                          min={0}
                          max={100}
                          step={1}
                          value={[draft.approvalProbability]}
                          onValueChange={([value]) =>
                            setDraft((current) => ({
                              ...current,
                              approvalProbability: value ?? current.approvalProbability,
                            }))
                          }
                        />
                      </Field>
                      <Field>
                        <div className="flex justify-between gap-3">
                          <FieldLabel htmlFor="maximum-retries">Maximum retries</FieldLabel>
                          <output className="font-mono text-xs tabular-nums">
                            {draft.maxRetries}
                          </output>
                        </div>
                        <Slider
                          id="maximum-retries"
                          aria-label="Maximum retries"
                          min={0}
                          max={5}
                          step={1}
                          value={[draft.maxRetries]}
                          onValueChange={([value]) =>
                            setDraft((current) => ({
                              ...current,
                              maxRetries: value ?? current.maxRetries,
                            }))
                          }
                        />
                      </Field>
                    </FieldGroup>
                  </FieldSet>
                  <Field className="max-w-sm">
                    <FieldLabel htmlFor="simulation-seed">Reproducibility seed</FieldLabel>
                    <Input
                      id="simulation-seed"
                      className="font-mono"
                      type="number"
                      min="0"
                      max="4294967295"
                      step="1"
                      value={draft.seed}
                      onChange={(event) =>
                        setDraft((current) => ({
                          ...current,
                          seed: Math.min(4294967295, Math.max(0, Number(event.target.value) || 0)),
                        }))
                      }
                    />
                    <FieldDescription>
                      Use the same seed and configuration to reproduce the same logical run
                      sequence.
                    </FieldDescription>
                  </Field>
                  <FieldDescription>
                    <span className="font-medium text-foreground">How these controls work:</span>{' '}
                    Tool failure probability is sampled for each tool attempt; approval probability
                    is sampled once per execution. Small batches will not necessarily match the
                    exact percentages. Maximum retries counts additional attempts after a failed
                    tool call. Reusing the same seed and configuration reproduces the same logical
                    run sequence.
                  </FieldDescription>
                </>
              ) : null}
            </FieldGroup>
          </div>
          <DialogFooter className="shrink-0 border-t px-5 py-4 sm:px-6">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">
              <Play className="mr-2 size-4" />
              {isLocalSimulation ? `Run ${draft.executionCount} runs` : 'Run with Groq'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
