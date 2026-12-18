<?php

namespace App\Models\Concerns;

/**
 * Eloquent formats a datetime in whatever timezone it arrives with, so
 * "2027-02-01T17:00:00+08:00" would be stored as 17:00 in a UTC column. This converts every
 * date attribute to UTC before it is written. Use it on any model that takes client-supplied times.
 */
trait StoresUtc
{
    public function fromDateTime($value)
    {
        if (blank($value)) {
            return parent::fromDateTime($value);
        }

        return parent::fromDateTime($this->asDateTime($value)->copy()->utc());
    }
}
