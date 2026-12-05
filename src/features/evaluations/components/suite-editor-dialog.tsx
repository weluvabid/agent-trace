'use client';

import type { FormEvent } from 'react';
import { Plus, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { AssertionEditor } from '@/features/evaluations/components/assertion-editor';
import { isAssertionValid } from '@/features/evaluations/model';
import { MAX_EVALUATION_ASSERTIONS } from '@/evaluation/evaluate';
import type { Assertion, EvaluationSuite } from '@/domain/model';

interface SuiteEditorDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly isNewVersion: boolean;
  readonly suite: EvaluationSuite;
  readonly name: string;
  readonly onNameChange: (name: string) => void;
  readonly assertions: readonly Assertion[];
  readonly onAssertionChange: (index: number, assertion: Assertion) => void;
  readonly onAssertionRemove: (index: number) => void;
  readonly onAddAssertion: () => void;
  readonly saving: boolean;
  readonly onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  readonly onCancel: () => void;
}

export function SuiteEditorDialog({
  open,
  onOpenChange,
  isNewVersion,
  suite,
  name,
  onNameChange,
  assertions,
  onAssertionChange,
  onAssertionRemove,
  onAddAssertion,
  saving,
  onSubmit,
  onCancel,
}: SuiteEditorDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] max-w-3xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 border-b px-6 py-5 text-left sm:px-7">
          <DialogTitle>
            {isNewVersion
              ? `Create ${suite.name} v${suite.version + 1}`
              : 'Create evaluation suite'}
          </DialogTitle>
          <DialogDescription>
            Define deterministic checks for recorded agent behaviour. Saving creates an immutable
            suite version.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit(event);
          }}
        >
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5 sm:px-7">
            <FieldSet>
              <FieldLegend>Suite details</FieldLegend>
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="evaluation-suite-name">Suite name</FieldLabel>
                  <Input
                    id="evaluation-suite-name"
                    value={name}
                    maxLength={80}
                    onChange={(event) => onNameChange(event.target.value)}
                    placeholder="e.g. Research quality baseline"
                    required
                  />
                  <FieldDescription>
                    {isNewVersion
                      ? 'This creates a new immutable version; previous versions remain unchanged.'
                      : 'Give this collection of behavioural checks a clear, reusable name.'}
                  </FieldDescription>
                </Field>
              </FieldGroup>
            </FieldSet>
            <FieldSet>
              <FieldLegend>
                Assertions ({assertions.length}/{MAX_EVALUATION_ASSERTIONS})
              </FieldLegend>
              <FieldDescription>
                Each assertion is evaluated against the selected execution trace.
              </FieldDescription>
              <FieldGroup className="max-h-none gap-3 overflow-y-visible pr-1 lg:max-h-[360px] lg:overflow-y-auto">
                {assertions.map((assertion, index) => (
                  <AssertionEditor
                    key={index}
                    assertion={assertion}
                    onChange={(next) => onAssertionChange(index, next)}
                    onRemove={() => onAssertionRemove(index)}
                  />
                ))}
                <div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={assertions.length >= MAX_EVALUATION_ASSERTIONS}
                    onClick={onAddAssertion}
                  >
                    <Plus className="mr-1 size-3.5" /> Add assertion
                  </Button>
                </div>
              </FieldGroup>
            </FieldSet>
          </div>
          <DialogFooter className="shrink-0 border-t px-6 py-4 sm:px-7">
            <Button type="button" variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={
                saving ||
                !name.trim() ||
                assertions.length === 0 ||
                assertions.length > MAX_EVALUATION_ASSERTIONS ||
                !assertions.every(isAssertionValid)
              }
            >
              <Save className="mr-2 size-4" />
              {saving ? 'Saving…' : isNewVersion ? 'Save new version' : 'Save suite'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
