import React from "react";
import { Box, Text } from "ink";
import Spinner from "ink-spinner";
import type { TicketFixStatus } from "../types.js";

type Props = {
  statuses: TicketFixStatus[];
};

const StatusIcon = ({ status }: { status: TicketFixStatus["status"] }) => {
  switch (status) {
    case "pending":
      return <Text dimColor>-</Text>;
    case "running":
      return (
        <Text color="blue">
          <Spinner type="dots" />
        </Text>
      );
    case "success":
      return <Text color="green">+</Text>;
    case "failed":
      return <Text color="red">x</Text>;
  }
};

export const ProgressView = ({ statuses }: Props) => {
  const running = statuses.filter((s) => s.status === "running").length;
  const done = statuses.filter(
    (s) => s.status === "success" || s.status === "failed",
  ).length;

  return (
    <Box flexDirection="column">
      <Text bold>
        Fixing tickets ({done}/{statuses.length})
      </Text>
      <Text> </Text>

      {statuses.map((s) => (
        <Box key={s.ticketId} gap={1}>
          <StatusIcon status={s.status} />
          <Text>
            {s.ticketId}
          </Text>
          <Text dimColor>{s.title.slice(0, 50)}</Text>
          {s.status === "success" && s.confidence && (
            <Text color="green">[{s.confidence}]</Text>
          )}
          {s.status === "failed" && s.error && (
            <Text color="red">{s.error.slice(0, 60)}</Text>
          )}
        </Box>
      ))}
    </Box>
  );
};
