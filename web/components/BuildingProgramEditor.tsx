"use client";

import { useRef, useState, type ChangeEvent } from "react";
import {
  buildingProjectLimits as limits,
  parseBuildingProject,
  serializeBuildingProject,
  validateBuildingProject,
  type BuildingProject,
} from "@/lib/building-project";
import { InputField, ToggleField, ToolButton } from "./lab";

type EditorProps = { project: BuildingProject; onApply: (project: BuildingProject) => void };

function NumberField({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <InputField
      label={label}
      className="w-32"
      type="number"
      step={1}
      min={min}
      max={Number.isFinite(max) ? max : undefined}
      value={Number.isNaN(value) ? "" : value}
      onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
    />
  );
}

export function BuildingProgramEditor(props: EditorProps) {
  return <ProgramDraft key={JSON.stringify(props.project)} {...props} />;
}

function ProgramDraft({ project, onApply }: EditorProps) {
  const [draft, setDraft] = useState(project);
  const [roomKeys, setRoomKeys] = useState(() => project.program.rooms.map((_, index) => index));
  const nextRoomKey = useRef(roomKeys.length);
  const importRequest = useRef(0);
  const [feedback, setFeedback] = useState<{ kind: "error" | "status"; text: string } | null>(null);
  const { program, roomNames } = draft;
  const dirty = JSON.stringify(draft) !== JSON.stringify(project);

  function replaceDraft(next: BuildingProject) {
    importRequest.current++;
    setDraft(next);
    setFeedback(null);
  }

  function editProgram(changes: Partial<BuildingProject["program"]>) {
    replaceDraft({ ...draft, program: { ...program, ...changes } });
  }

  function reportError(error: unknown) {
    setFeedback({
      kind: "error",
      text: error instanceof Error ? error.message : "The room program could not be opened.",
    });
  }

  async function importProject(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) {
      return;
    }
    const request = ++importRequest.current;
    try {
      if (file.size > limits.fileBytes) {
        throw new Error("Room program files must be at most 32 KB.");
      }
      const imported = parseBuildingProject(await file.text());
      if (request === importRequest.current) {
        setDraft(imported);
        setRoomKeys(imported.program.rooms.map(() => nextRoomKey.current++));
        setFeedback({ kind: "status", text: "Room program loaded into the draft." });
      }
    } catch (error) {
      if (request === importRequest.current) {
        reportError(error);
      }
    }
  }

  function addRoom() {
    const roomNumber = program.rooms.length;
    replaceDraft({
      ...draft,
      roomNames: [...roomNames, `Room ${roomNumber + 1}`],
      program: {
        ...program,
        rooms: [...program.rooms, { width: 1, depth: 1, target: { x: 0, y: 0 } }],
        passages: [...program.passages, [0, roomNumber]],
      },
    });
    setRoomKeys([...roomKeys, nextRoomKey.current++]);
  }

  function removeRoom(index: number) {
    replaceDraft({
      ...draft,
      roomNames: roomNames.filter((_, room) => room !== index),
      program: {
        ...program,
        rooms: program.rooms.filter((_, room) => room !== index),
        passages: program.passages
          .filter((pair) => !pair.includes(index))
          .map(([a, b]) => [a > index ? a - 1 : a, b > index ? b - 1 : b]),
      },
    });
    setRoomKeys(roomKeys.filter((_, room) => room !== index));
  }

  function downloadProject() {
    try {
      const json = serializeBuildingProject(draft);
      const link = document.createElement("a");
      const filename = draft.name
        .trim()
        .replace(/[^\p{L}\p{N}_-]+/gu, "-")
        .replace(/^-+|-+$/g, "");
      link.download = `${filename || "room-program"}.json`;
      link.href = `data:application/json;charset=utf-8,${encodeURIComponent(json)}`;
      link.click();
      setFeedback({ kind: "status", text: "Room program JSON downloaded." });
    } catch (error) {
      reportError(error);
    }
  }

  const fields = "flex flex-wrap items-end gap-3";
  return (
    <form
      className="grid gap-5"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        try {
          const validated = validateBuildingProject(draft);
          importRequest.current++;
          onApply(validated);
        } catch (error) {
          reportError(error);
        }
      }}
    >
      <div className={fields}>
        <InputField
          label="Project name"
          className="w-64"
          type="text"
          maxLength={limits.nameLength}
          value={draft.name}
          onChange={(event) => replaceDraft({ ...draft, name: event.currentTarget.value })}
        />
        <NumberField
          label="Envelope width"
          value={program.width}
          min={1}
          max={limits.width}
          onChange={(width) => editProgram({ width })}
        />
        <NumberField
          label="Envelope depth"
          value={program.depth}
          min={1}
          max={limits.depth}
          onChange={(depth) => editProgram({ depth })}
        />
        <NumberField
          label="West entrance row"
          value={program.entranceY}
          min={0}
          max={program.depth - 1}
          onChange={(entranceY) => editProgram({ entranceY })}
        />
      </div>
      <p className="text-sm text-muted-foreground">
        Sizes and places are in cells of 2 m. Room 1 gets the west entrance. A target is the
        preferred top left corner, counted from (0, 0).
      </p>
      <div className="grid gap-5 divide-y divide-border">
        {program.rooms.map((room, index) => {
          function updateRoom(changes: Partial<typeof room>) {
            editProgram({
              rooms: program.rooms.map((entry, i) =>
                i === index ? { ...entry, ...changes } : entry,
              ),
            });
          }

          return (
            <fieldset key={roomKeys[index]} className="grid min-w-0 gap-3 pb-5">
              <legend className="mb-2 text-sm font-medium">
                Room {index + 1}
                {index === 0 && ", entrance"}
              </legend>
              <div className={fields}>
                <InputField
                  label="Name"
                  className="w-64"
                  type="text"
                  maxLength={limits.nameLength}
                  value={roomNames[index]}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    replaceDraft({
                      ...draft,
                      roomNames: roomNames.map((name, i) => (i === index ? value : name)),
                    });
                  }}
                />
                <NumberField
                  label="Width"
                  value={room.width}
                  min={1}
                  max={program.width}
                  onChange={(width) => updateRoom({ width })}
                />
                <NumberField
                  label="Depth"
                  value={room.depth}
                  min={1}
                  max={program.depth}
                  onChange={(depth) => updateRoom({ depth })}
                />
                <NumberField
                  label="Target X"
                  value={room.target.x}
                  min={0}
                  max={program.width - 1}
                  onChange={(x) => updateRoom({ target: { ...room.target, x } })}
                />
                <NumberField
                  label="Target Y"
                  value={room.target.y}
                  min={0}
                  max={program.depth - 1}
                  onChange={(y) => updateRoom({ target: { ...room.target, y } })}
                />
                <ToolButton
                  type="button"
                  variant="ghost"
                  disabled={program.rooms.length === 1}
                  onClick={() => removeRoom(index)}
                  aria-label={`Remove room ${index + 1}`}
                >
                  Remove room
                </ToolButton>
              </div>
            </fieldset>
          );
        })}
      </div>
      <div>
        <ToolButton type="button" disabled={program.rooms.length >= limits.rooms} onClick={addRoom}>
          Add room
        </ToolButton>
      </div>
      <fieldset className="min-w-0">
        <legend className="mb-1 text-sm font-medium">Required doors</legend>
        {program.rooms.length === 1 ? (
          <p className="text-sm text-muted-foreground">The west entrance serves the only room.</p>
        ) : (
          <div className="grid gap-x-6 pl-3 sm:grid-cols-2 lg:grid-cols-3">
            {roomNames.flatMap((first, a) =>
              roomNames.slice(a + 1).map((second, offset) => {
                const b = a + offset + 1;
                const matches = ([left, right]: [number, number]) =>
                  (left === a && right === b) || (left === b && right === a);
                return (
                  <ToggleField
                    key={`${roomKeys[a]}-${roomKeys[b]}`}
                    label={`${a + 1}. ${first} ↔ ${b + 1}. ${second}`}
                    checked={program.passages.some(matches)}
                    onChange={(checked) => {
                      const passages: [number, number][] = checked
                        ? [...program.passages, [a, b]]
                        : program.passages.filter((pair) => !matches(pair));
                      editProgram({ passages });
                    }}
                  />
                );
              }),
            )}
          </div>
        )}
      </fieldset>
      <div className={fields}>
        <ToolButton type="submit" variant="default" disabled={!dirty}>
          Apply room program
        </ToolButton>
        <ToolButton
          type="button"
          disabled={!dirty}
          onClick={() => {
            replaceDraft(project);
            setRoomKeys(project.program.rooms.map(() => nextRoomKey.current++));
          }}
        >
          Discard changes
        </ToolButton>
        <ToolButton type="button" onClick={downloadProject}>
          Download program JSON
        </ToolButton>
        <InputField
          label="Import program JSON"
          className="w-64"
          type="file"
          accept=".json,application/json"
          onChange={importProject}
        />
      </div>
      {feedback && (
        <p
          role={feedback.kind === "error" ? "alert" : "status"}
          className={feedback.kind === "error" ? "text-sm text-destructive" : "text-sm"}
        >
          {feedback.text}
        </p>
      )}
    </form>
  );
}
