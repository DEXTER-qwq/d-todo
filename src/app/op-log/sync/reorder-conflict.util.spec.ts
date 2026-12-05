import { Action, ActionReducer, MetaReducer } from '@ngrx/store';
import { projectReducer } from '../../features/project/store/project.reducer';
import { tagReducer } from '../../features/tag/store/tag.reducer';
import { taskReducer } from '../../features/tasks/store/task.reducer';
import { plannerReducer } from '../../features/planner/store/planner.reducer';
import { Section, SectionState } from '../../features/section/section.model';
import {
  addSection,
  addTaskToSection,
  removeTaskFromSection,
  updateSection,
  updateSectionOrder,
} from '../../features/section/store/section.actions';
import {
  initialSectionState,
  sectionReducer,
} from '../../features/section/store/section.reducer';
import {
  SimpleCounterCopy,
  SimpleCounterState,
  SimpleCounterType,
} from '../../features/simple-counter/simple-counter.model';
import {
  addSimpleCounter,
  deleteSimpleCounter,
  setSimpleCounterCounterForDate,
  setSimpleCounterCounterToday,
  updateSimpleCounter,
  updateSimpleCounterOrder,
} from '../../features/simple-counter/store/simple-counter.actions';
import {
  initialSimpleCounterState,
  simpleCounterReducer,
} from '../../features/simple-counter/store/simple-counter.reducer';
import { EMPTY_SIMPLE_COUNTER } from '../../features/simple-counter/simple-counter.const';
import { WorkContextType } from '../../features/work-context/work-context.model';
import { META_REDUCERS } from '../../root-store/meta/meta-reducer-registry';
import { reducerFailureGuardMetaReducer } from '../../root-store/meta/reducer-failure-guard.meta-reducer';
import { actionLoggerReducer } from '../../root-store/meta/action-logger.reducer';
import { createBaseState } from '../../root-store/meta/task-shared-meta-reducers/test-utils';
import { RootState } from '../../root-store/root-state';
import { operationCaptureMetaReducer } from '../capture/operation-capture.meta-reducer';
import { EntityConflict, Operation, OpType } from '../core/operation.types';
import { PersistentAction } from '../core/persistent-action.interface';
import {
  areCommutingReorderAndContentOperations,
  isReissuedReorderCrossing,
  keptCommutingReorders,
  KeptReorders,
  nonCommutingPendingOps,
  rebaseKeptReorders,
  selectCrossedPendingReorders,
} from './reorder-conflict.util';

/**
 * Pins the one reorder rule to what the reducers write. Every field of every
 * single-entity patch runs through the real feature reducers and the registered
 * meta-reducers against every reorder shape; the `Required<…>` fixtures make a
 * new model field a compile error here until it is exercised. Whatever the rule
 * admits must leave the reordered list and its membership alone, commute with
 * the reorder in both application orders and stay idempotent, because restart
 * replays a rejected original, the concurrent order and then the reissue.
 */
type State = RootState & {
  section: SectionState;
  simpleCounter: SimpleCounterState;
};

const P = 'project1';
const OTHER_PROJECT = 'project2';
const DAY = '2026-09-20';
const OTHER_DAY = '2026-09-19';

// The guard would hide a throw; capture and the logger never write state.
const skipped: MetaReducer[] = [
  reducerFailureGuardMetaReducer,
  operationCaptureMetaReducer,
  actionLoggerReducer,
];
const reduce: ActionReducer<State> = META_REDUCERS.filter(
  (meta) => !skipped.includes(meta),
).reduceRight(
  (inner, meta) => meta(inner) as ActionReducer<State>,
  (s: State | undefined, a: Action): State => {
    const st = s as State;
    return {
      ...st,
      tasks: taskReducer(st.tasks, a),
      tag: tagReducer(st.tag, a),
      projects: projectReducer(st.projects, a),
      planner: plannerReducer(st.planner, a),
      section: sectionReducer(st.section, a),
      simpleCounter: simpleCounterReducer(st.simpleCounter, a),
    };
  },
);
const apply = (s: State, actions: Action[]): State => actions.reduce(reduce, s);

const buildBase = (): State => {
  const base = createBaseState();
  const project = base.projects.entities[P]!;
  return apply(
    {
      ...base,
      projects: {
        ids: [P, OTHER_PROJECT],
        entities: { [P]: project, [OTHER_PROJECT]: { ...project, id: OTHER_PROJECT } },
      },
      section: initialSectionState,
      simpleCounter: initialSimpleCounterState,
    },
    [
      ...['alpha', 'foreign', 'beta', 'untouched'].map((id) =>
        addSection({
          section: {
            id,
            title: id,
            contextId: id === 'foreign' ? 'TODAY' : P,
            contextType: id === 'foreign' ? WorkContextType.TAG : WorkContextType.PROJECT,
            taskIds: id === 'alpha' ? ['s-a', 's-b'] : id === 'beta' ? ['s-c'] : [],
          },
        }),
      ),
      ...['a', 'disabled', 'b', 'u'].map((id) =>
        addSimpleCounter({
          simpleCounter: {
            ...EMPTY_SIMPLE_COUNTER,
            id,
            title: id,
            isEnabled: id !== 'disabled',
            type: SimpleCounterType.StopWatch,
            countOnDay: Object.fromEntries([[DAY, 1]]),
          },
        }),
      ),
    ],
  );
};

// Every model field, each with a value that differs from the fixture.
const COUNTER_FIELDS: Required<SimpleCounterCopy> = {
  id: 'a',
  title: 'changed',
  isEnabled: false,
  isHideButton: true,
  icon: 'star',
  type: SimpleCounterType.ClickCounter,
  isTrackStreaks: true,
  streakMinValue: 3,
  streakMode: 'weekly-frequency',
  streakWeekDays: Object.fromEntries([[1, true]]),
  streakWeeklyFrequency: 2,
  countdownDuration: 60000,
  countOnDay: Object.fromEntries([[DAY, 4]]),
  isOn: true,
};
const SECTION_FIELDS: Required<Section> = {
  id: 'alpha',
  contextId: 'TODAY',
  contextType: WorkContextType.TAG,
  title: 'changed',
  isExpanded: false,
  taskIds: ['task-x'],
};

interface Reorder {
  name: string;
  action: PersistentAction;
  /** The ordered list the reorder writes. */
  list: (s: State) => string[];
  /** The entities that belong to that list. */
  members: (s: State) => string[];
}
const sorted = (ids: (string | undefined)[]): string[] =>
  ids.filter((id): id is string => !!id).sort();
const reorders: Reorder[] = [
  {
    name: 'habits',
    action: updateSimpleCounterOrder({ ids: ['b', 'a', 'u'] }),
    list: (s) => s.simpleCounter.ids,
    members: (s) => sorted(s.simpleCounter.ids),
  },
  {
    name: 'sections',
    action: updateSectionOrder({ contextId: P, ids: ['beta', 'alpha', 'untouched'] }),
    list: (s) => s.section.ids,
    // The context is the pair: the reorder selects its slots by contextId.
    members: (s) =>
      sorted(
        Object.values(s.section.entities).map((section) =>
          section?.contextId === P && section.contextType === WorkContextType.PROJECT
            ? section.id
            : '',
        ),
      ),
  },
  // Section placements write the `taskIds` of the sections they declare (#10969).
  ...[
    {
      name: 'cross-section task move',
      action: addTaskToSection({
        sectionId: 'beta',
        taskId: 's-a',
        afterTaskId: 's-c',
        sourceSectionId: 'alpha',
      }),
    },
    {
      name: 'task placement within a section',
      action: addTaskToSection({
        sectionId: 'alpha',
        taskId: 's-b',
        afterTaskId: null,
        sourceSectionId: 'alpha',
      }),
    },
    {
      name: 'task removal from a section',
      action: removeTaskFromSection({
        sectionId: 'alpha',
        taskId: 's-a',
        workContextId: P,
        workContextType: WorkContextType.PROJECT,
        workContextAfterTaskId: null,
      }),
    },
  ].map(
    ({ name, action }): Reorder => ({
      name,
      action,
      list: (s) => [
        ...s.section.entities['alpha']!.taskIds,
        '|',
        ...s.section.entities['beta']!.taskIds,
      ],
      members: (s) =>
        sorted([
          ...s.section.entities['alpha']!.taskIds,
          ...s.section.entities['beta']!.taskIds,
        ]),
    }),
  ),
];

interface Patch {
  action: PersistentAction;
  target: string;
  changes: Record<string, unknown>;
}
const patchesFor = (reorder: Reorder): Patch[] => {
  const each = (
    target: string,
    fields: object,
    build: (changes: Record<string, unknown>) => PersistentAction,
  ): Patch[] =>
    [
      ...Object.entries(fields).map(([field, value]) => ({ [field]: value })),
      { id: 'renamed' },
    ].map((changes) => ({ action: build(changes), target, changes }));
  switch (reorder.action.meta.entityType) {
    case 'SIMPLE_COUNTER':
      return [
        ...each('a', COUNTER_FIELDS, (changes) =>
          updateSimpleCounter({
            simpleCounter: { id: 'a', changes: changes as Partial<SimpleCounterCopy> },
          }),
        ),
        {
          action: setSimpleCounterCounterToday({ id: 'a', newVal: 7, today: DAY }),
          target: 'a',
          changes: { countOnDay: DAY },
        },
        {
          action: setSimpleCounterCounterForDate({ id: 'a', newVal: 8, date: OTHER_DAY }),
          target: 'a',
          changes: { countOnDay: OTHER_DAY },
        },
      ];
    default:
      return each('alpha', SECTION_FIELDS, (changes) =>
        updateSection({ section: { id: 'alpha', changes: changes as Partial<Section> } }),
      );
  }
};

/**
 * The stops the rule must keep, spelled out here rather than read from the util:
 * identity changes; moves to another container of the list (`updateSectionOrder`
 * selects slots by context); and `section.taskIds`, the placement list its own
 * actions own.
 */
const expectedStop = (reorder: Reorder, patch: Patch): string | undefined => {
  const fields = Object.keys(patch.changes);
  const { entityIds, entityId } = reorder.action.meta;
  const listed = entityIds ?? [entityId];
  if (!listed.includes(patch.target)) return 'the order does not list it';
  if (fields.includes('id') && patch.changes['id'] !== patch.target) return 'identity';
  if (reorder.action.meta.entityType === 'SECTION') {
    if (fields.includes('contextId') || fields.includes('contextType'))
      return 'container move';
    if (fields.includes('taskIds')) return 'task placement';
  }
  return undefined;
};

let opSeq = 0;
const toOp = (action: PersistentAction): Operation => {
  const { type, meta, ...actionPayload } = action;
  return {
    id: `op-${++opSeq}`,
    actionType: type,
    opType: meta.opType,
    entityType: meta.entityType,
    entityId: meta.entityId ?? meta.entityIds![0],
    entityIds: meta.entityIds ?? (meta.entityId ? [meta.entityId] : undefined),
    payload: { actionPayload, entityChanges: [] },
    clientId: 'test',
    vectorClock: { test: 1 },
    timestamp: 1,
    schemaVersion: 1,
  } as Operation;
};

describe('reorder rule against the real reducers', () => {
  let base: State;
  beforeAll(() => {
    base = buildBase();
  });

  for (const reorder of reorders) {
    for (const patch of patchesFor(reorder)) {
      const stop = expectedStop(reorder, patch);
      const changes = Object.entries(patch.changes).map(
        ([field, value]) => `${field}=${typeof value === 'object' ? '{…}' : value}`,
      );
      it(
        `${reorder.name} × ${patch.action.type} ${patch.target} {${changes}}: ` +
          (stop ? `keeps the safety stop (${stop})` : 'commutes'),
        () => {
          const [order, edit] = [toOp(reorder.action), toOp(patch.action)];
          const admitted = areCommutingReorderAndContentOperations(order, edit);
          expect(areCommutingReorderAndContentOperations(edit, order)).toBe(admitted);
          expect(admitted).toBe(!stop);
          if (!admitted) return;
          const edited = reduce(base, patch.action);
          expect(reorder.list(edited)).toEqual(reorder.list(base));
          expect(reorder.members(edited)).toEqual(reorder.members(base));
          const both = reduce(edited, reorder.action);
          expect(reduce(reduce(base, reorder.action), patch.action)).toEqual(both);
          expect(reduce(edited, patch.action)).toEqual(edited);
          expect(reduce(both, patch.action)).toEqual(both);
        },
      );
    }
  }

  it('refuses a patch whose declared entity type is not its action', () => {
    const order = toOp(updateSimpleCounterOrder({ ids: ['b', 'a', 'u'] }));
    const content = toOp(
      updateSection({ section: { id: 'alpha', changes: { title: 'x' } } }),
    );
    expect(
      areCommutingReorderAndContentOperations(order, {
        ...content,
        entityType: 'SIMPLE_COUNTER',
      }),
    ).toBe(false);
  });
});

describe('reissued reorder crossings (#10377)', () => {
  let base: State;
  beforeAll(() => {
    base = buildBase();
  });

  it('admits competing habit orders but not a habit delete', () => {
    const order = toOp(updateSimpleCounterOrder({ ids: ['b', 'a', 'u'] }));
    const other = toOp(updateSimpleCounterOrder({ ids: ['u', 'b', 'a'] }));
    const del = toOp(deleteSimpleCounter({ id: 'a' }));
    expect(isReissuedReorderCrossing(order, other)).toBeTrue();
    // Different habit sets (a habit added, enabled or disabled on one device)
    // fill different slots on each side: they keep the stop.
    const withAdded = toOp(updateSimpleCounterOrder({ ids: ['new', 'b', 'a', 'u'] }));
    expect(isReissuedReorderCrossing(order, withAdded)).toBeFalse();
    expect(isReissuedReorderCrossing(withAdded, order)).toBeFalse();
    expect(isReissuedReorderCrossing(order, del)).toBeFalse();
    expect(isReissuedReorderCrossing(del, order)).toBeFalse();
    // The habit order fills the slots of the habits it lists; a delete of a
    // listed habit shifts them around an unlisted (disabled) one.
    const deleteHabit = deleteSimpleCounter({ id: 'a' });
    const reorder = updateSimpleCounterOrder({ ids: ['b', 'a', 'u'] });
    expect(apply(base, [deleteHabit, reorder]).simpleCounter.ids).not.toEqual(
      apply(base, [reorder, deleteHabit]).simpleCounter.ids,
    );
  });

  it('refuses sections and bulk deletes', () => {
    const pairs: [PersistentAction, PersistentAction][] = [
      [
        updateSectionOrder({ contextId: P, ids: ['alpha', 'beta'] }),
        updateSectionOrder({ contextId: P, ids: ['beta', 'alpha'] }),
      ],
    ];
    for (const [first, second] of pairs) {
      expect(isReissuedReorderCrossing(toOp(first), toOp(second))).toBeFalse();
    }
    const order = toOp(updateSimpleCounterOrder({ ids: ['b', 'a', 'u'] }));
    const bulk = { ...toOp(deleteSimpleCounter({ id: 'a' })), entityIds: ['a', 'b'] };
    expect(isReissuedReorderCrossing(order, bulk)).toBeFalse();
  });

  it('selects each pending order with the last concurrent crossing as proof', () => {
    const pending = {
      ...toOp(updateSimpleCounterOrder({ ids: ['b', 'a', 'u'] })),
      vectorClock: { local: 1 },
    };
    const edit = {
      ...toOp(
        updateSimpleCounter({ simpleCounter: { id: 'a', changes: { title: 'x' } } }),
      ),
    };
    const first = {
      ...toOp(updateSimpleCounterOrder({ ids: ['u', 'a', 'b'] })),
      vectorClock: { remote: 1 },
    };
    const second = {
      ...toOp(updateSimpleCounterOrder({ ids: ['a', 'u', 'b'] })),
      vectorClock: { remote: 2 },
    };
    const seen = {
      ...toOp(updateSimpleCounterOrder({ ids: ['a', 'b', 'u'] })),
      vectorClock: { local: 1, remote: 3 },
    };
    expect(selectCrossedPendingReorders([pending, edit], [first, second, edit])).toEqual([
      { opId: pending.id, op: pending, existingClock: second.vectorClock },
    ]);
    // A remote op that already saw the pending order does not cross it.
    expect(selectCrossedPendingReorders([pending], [seen])).toEqual([]);
  });
});

describe('a pending order beside a conflict on a listed entity (#10420)', () => {
  let base: State;
  beforeAll(() => {
    base = buildBase();
  });
  const habitOrder = updateSimpleCounterOrder({ ids: ['b', 'a', 'u'] });
  const lwwRow = (
    entityType: 'SIMPLE_COUNTER' | 'NOTE',
    id: string,
    mode: 'replace' | 'patch',
    fields: Record<string, unknown>,
  ): PersistentAction =>
    ({
      type: `[${entityType}] LWW Update`,
      id,
      ...fields,
      meta: {
        isPersistent: true,
        entityType,
        entityId: id,
        opType: OpType.Update,
        isRemote: true,
        lwwUpdateMode: mode,
      },
    }) as unknown as PersistentAction;
  // The action's own `type` shadows a habit's: no row carries one
  // (lww-snapshot-patch-mode.util.ts).
  const replaced: Partial<SimpleCounterCopy> = {
    ...EMPTY_SIMPLE_COUNTER,
    ...COUNTER_FIELDS,
  };
  delete replaced.type;
  const habitRows = [
    lwwRow('SIMPLE_COUNTER', 'a', 'replace', replaced),
    lwwRow('SIMPLE_COUNTER', 'a', 'patch', { title: 'changed', isEnabled: false }),
  ];

  describe('with a fixed clock', () => {
    // A row stamps `modified` with the apply time.
    beforeEach(() => {
      jasmine.clock().install();
      jasmine.clock().mockDate(new Date(2026, 8, 20));
    });
    afterEach(() => jasmine.clock().uninstall());
    for (const row of habitRows) {
      it(`a habit LWW row (${(row.meta as { lwwUpdateMode: string }).lwwUpdateMode}) commutes with a habit order listing it`, () => {
        const [order, edit] = [toOp(habitOrder), toOp(row)];
        expect(areCommutingReorderAndContentOperations(order, edit)).toBeTrue();
        expect(areCommutingReorderAndContentOperations(edit, order)).toBeTrue();
        // The row writes the habit only: the order and its slots stay.
        const edited = reduce(base, row);
        expect(edited.simpleCounter.ids).toEqual(base.simpleCounter.ids);
        const both = reduce(edited, habitOrder);
        expect(reduce(reduce(base, habitOrder), row)).toEqual(both);
        expect(reduce(both, row)).toEqual(both);
      });
    }
  });

  it('keeps the stop for a row of an unlisted habit and mismatched action types', () => {
    const order = toOp(habitOrder);
    const unlisted = toOp(lwwRow('SIMPLE_COUNTER', 'disabled', 'patch', { title: 'x' }));
    expect(areCommutingReorderAndContentOperations(order, unlisted)).toBeFalse();
    // A row whose action names another entity type than it declares.
    const mismatched = { ...toOp(habitRows[1]), actionType: '[NOTE] LWW Update' };
    expect(
      areCommutingReorderAndContentOperations(order, mismatched as Operation),
    ).toBeFalse();
  });

  it('leaves a commuting pending order out of the conflict, never a stopping one', () => {
    const order = toOp(habitOrder);
    const count = toOp(setSimpleCounterCounterToday({ id: 'a', newVal: 3, today: DAY }));
    const remoteRename = toOp(
      updateSimpleCounter({ simpleCounter: { id: 'a', changes: { title: 'r' } } }),
    );
    const remoteDelete = toOp(deleteSimpleCounter({ id: 'a' }));
    // The count and the rename both write the habit; the order commutes.
    expect(nonCommutingPendingOps(remoteRename, [order, count])).toEqual([count]);
    expect(nonCommutingPendingOps(remoteRename, [order])).toEqual([]);
    expect(nonCommutingPendingOps(toOp(habitRows[0]), [order, count])).toEqual([count]);
    // A habit delete does not commute with the order: it stays in, and stops.
    expect(nonCommutingPendingOps(remoteDelete, [order, count])).toEqual([order, count]);
    // A pending local delete keeps the order in too: a remote win recreates
    // the habit at the end of the list on this device only.
    const localDelete = toOp(deleteSimpleCounter({ id: 'a' }));
    expect(nonCommutingPendingOps(remoteRename, [order, localDelete])).toEqual([
      order,
      localDelete,
    ]);
    expect(nonCommutingPendingOps(toOp(habitRows[1]), [order, localDelete])).toEqual([
      order,
      localDelete,
    ]);
  });

  it('keeps a section order in a conflict on a section it lists', () => {
    const order = toOp(updateSectionOrder({ contextId: P, ids: ['beta', 'alpha'] }));
    const rename = (title: string): Operation =>
      toOp(updateSection({ section: { id: 'alpha', changes: { title } } }));
    const local = rename('local');
    // It commutes with the rename, but only note and habit orders stay out.
    expect(areCommutingReorderAndContentOperations(rename('remote'), order)).toBeTrue();
    expect(nonCommutingPendingOps(rename('remote'), [order, local])).toEqual([
      order,
      local,
    ]);
    const kept = keptCommutingReorders(
      [
        {
          entityType: 'SECTION',
          entityId: 'alpha',
          localOps: [local],
          remoteOps: [rename('remote')],
          suggestedResolution: 'remote',
        },
      ],
      new Map([['SECTION:alpha', [order, local]]]),
    );
    expect(kept.opIds.size).toBe(0);
  });

  it('keeps the left-out orders and the clock of the conflicts they cross', () => {
    const order = { ...toOp(habitOrder), vectorClock: { local: 2 } };
    const otherOrder = toOp(updateSimpleCounterOrder({ ids: ['u', 'b'] }));
    const count = toOp(setSimpleCounterCounterToday({ id: 'a', newVal: 3, today: DAY }));
    const conflict = (
      entityId: string,
      localOps: Operation[],
      remote: Record<string, number>,
    ): EntityConflict => ({
      entityType: 'SIMPLE_COUNTER',
      entityId,
      localOps,
      remoteOps: [{ ...count, id: `remote-${entityId}`, vectorClock: remote }],
      suggestedResolution: 'remote',
    });
    const pendingByEntity = new Map([
      ['SIMPLE_COUNTER:a', [order, count]],
      ['SIMPLE_COUNTER:b', [order, otherOrder]],
      ['SIMPLE_COUNTER:u', [order, otherOrder]],
    ]);
    const kept = keptCommutingReorders(
      [conflict('a', [count], { r1: 1 }), conflict('b', [otherOrder], { r2: 1 })],
      pendingByEntity,
    );
    // `otherOrder` is in a conflict (and would stop there); `order` crossed both.
    expect([...kept.opIds]).toEqual([order.id]);
    expect(kept.clockToDominate).toEqual({ r1: 1, r2: 1 });
    expect(kept.reissuedCrossings.size).toBe(0);
    expect(keptCommutingReorders([], pendingByEntity).opIds.size).toBe(0);
  });

  it('moves the kept orders with every later pending op of this client on a listed entity', async () => {
    const op = (id: string): Operation => ({ ...toOp(habitOrder), id });
    const entries = [
      { seq: 1, source: 'local', op: op('earlier') },
      { seq: 2, source: 'local', op: op('kept') },
      { seq: 3, source: 'remote', op: op('remote') },
      { seq: 4, source: 'local', op: op('later') },
      {
        seq: 5,
        source: 'local',
        op: { ...op('unlisted'), entityType: 'TASK', entityId: 'a', entityIds: ['a'] },
      },
    ];
    const store = {
      getUnsynced: jasmine.createSpy().and.resolveTo(entries),
      rebasePendingLocalOps: jasmine.createSpy().and.resolveTo([]),
    };
    const clockToDominate = { r: 1 };
    const kept = (...ids: string[]): KeptReorders => ({
      opIds: new Set(ids),
      clockToDominate,
      reissuedCrossings: new Map(),
    });
    await rebaseKeptReorders(store, kept('kept'), new Set());
    expect(store.rebasePendingLocalOps).toHaveBeenCalledOnceWith(
      ['kept', 'later'],
      clockToDominate,
    );
    store.getUnsynced.calls.reset();
    await rebaseKeptReorders(store, kept(), new Set());
    expect(store.getUnsynced).not.toHaveBeenCalled();
    // A kept order that is no longer pending moves nothing.
    store.rebasePendingLocalOps.calls.reset();
    await rebaseKeptReorders(store, kept('gone'), new Set());
    expect(store.rebasePendingLocalOps).not.toHaveBeenCalled();
  });
});
