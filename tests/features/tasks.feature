# Automated by e2e/tasks.e2e.js, whose test titles match the scenario names below.
Feature: Task Tracker web UI

  Background:
    Given there are no tasks

  Scenario: Load homepage shows the Task Tracker heading
    When I open the homepage
    Then I see the "Task Tracker" heading

  Scenario: Add a task with a title; it appears in the list
    Given I am on the homepage
    When I add a task titled "Buy milk"
    Then "Buy milk" appears in the list
    And the title box is empty

  Scenario: Add with a blank title shows "Title is required" and sends no request
    Given I am on the homepage
    When I add a task with a blank title
    Then I see "Title is required"
    And no request to create a task is sent

  Scenario: Toggle marks a task done, and the state survives a page reload
    Given a task "Buy milk" that is not done
    And I am on the homepage
    When I toggle "Buy milk"
    Then "Buy milk" is shown as done
    When I reload the page
    Then "Buy milk" is shown as done

  Scenario: Toggle again marks it not done
    Given a task "Buy milk" that is done
    And I am on the homepage
    When I toggle "Buy milk"
    Then "Buy milk" is shown as not done
    When I reload the page
    Then "Buy milk" is shown as not done

  Scenario: Delete removes the task from the list
    Given a task "Buy milk" that is not done
    And a task "Walk the dog" that is not done
    And I am on the homepage
    When I delete "Buy milk"
    Then "Buy milk" is not in the list
    And "Walk the dog" appears in the list

  Scenario: Search by title shows only matching tasks (q)
    Given a task "Buy milk" that is not done
    And a task "Walk the dog" that is not done
    And I am on the homepage
    When I search for "milk"
    Then "Buy milk" appears in the list
    And "Walk the dog" is not in the list
    When I clear the search
    Then "Walk the dog" appears in the list

  Scenario Outline: Filter by status shows only done or only not-done tasks (done=true / done=false)
    Given a task "Buy milk" that is done
    And a task "Walk the dog" that is not done
    And I am on the homepage
    When I filter by "<status>"
    Then "<shown>" appears in the list
    And "<hidden>" is not in the list

    Examples:
      | status   | shown        | hidden       |
      | done     | Buy milk     | Walk the dog |
      | not done | Walk the dog | Buy milk     |

  Scenario: Empty state shows "No tasks to show." when nothing matches
    Given I am on the homepage
    Then I see "No tasks to show."
    When I add a task titled "Buy milk"
    Then I do not see "No tasks to show."
    When I search for "nothing like this"
    Then I see "No tasks to show."
    When I clear the search
    And I delete "Buy milk"
    Then I see "No tasks to show."

  Scenario: Error banner shows the server's message when the list cannot load, and Retry loads it again
    Given a task "Buy milk" that is not done
    And the server cannot read the task list
    When I open the homepage
    Then the error banner shows "Database error"
    When the server can read the task list again
    And I press "Retry"
    Then "Buy milk" appears in the list
    And the error banner is gone

  Scenario: Due dates: a task created with a due date shows it, and the state is unchanged if you add the date
    Given I am on the homepage
    When I add a task titled "File taxes" with the due date "2027-04-15"
    Then "File taxes" shows "Due: 2027-04-15"
    And "File taxes" is shown as not done
