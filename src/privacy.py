class PrivacyError(ValueError):
    pass


def validate_prompt_payload(payload: dict) -> dict:
    allowed_fields = {"README", "file_tree", "languages", "commit_messages", "contribution_answers"}
    unknown = set(payload) - allowed_fields
    if unknown:
        raise PrivacyError(
            "Cloud payload contains fields outside the allowed project metadata: "
            + ", ".join(sorted(unknown))
        )
    return dict(payload)
