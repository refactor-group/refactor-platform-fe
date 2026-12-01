import React from "react";
import { NodeViewProps, NodeViewWrapper, NodeViewContent } from "@tiptap/react";
import { ProgrammingLanguageSelector } from "./programming-language-selector";
import { useIsCoachingSessionCancelled } from "@/lib/contexts/coaching-session-cancelled-context";

import "@/styles/code-block.scss";

const CodeBlock: React.FC<NodeViewProps> = ({
  node,
  updateAttributes,
  extension,
}) => {
  const language = node.attrs.language || "auto";
  const readOnly = useIsCoachingSessionCancelled();

  return (
    <NodeViewWrapper className="code-block">
      {!readOnly && <ProgrammingLanguageSelector
        languages={extension.options.lowlight.listLanguages()}
        placeholder={language}
        onSelect={(languageTitle: string) => {
          updateAttributes({ language: languageTitle });
        }}
      ></ProgrammingLanguageSelector>}
      <pre>
        <NodeViewContent />
      </pre>
    </NodeViewWrapper>
  );
};

export default CodeBlock;
