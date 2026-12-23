from modules.example.tasks import example_task


def test_example_task_is_idempotent() -> None:
    assert example_task.run("r-1") == {"resource_id": "r-1", "status": "processed"}
    assert example_task.run("r-1") == example_task.run("r-1")
    assert example_task.name == "example.process"
